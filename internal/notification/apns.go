package notification

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"time"

	"closeai/internal/domain"
	"github.com/golang-jwt/jwt/v5"
)

type APNs struct {
	endpoint, topic, teamID, keyID string
	key                            *ecdsa.PrivateKey
	client                         *http.Client
	bearer                         string
	issued                         time.Time
	queue                          chan domain.HumanRequest
	tokens                         func(context.Context) ([]string, error)
	logger                         *slog.Logger
}

func NewAPNs(keyPath, keyID, teamID, topic, environment string, tokens func(context.Context) ([]string, error), logger *slog.Logger) (*APNs, error) {
	if keyPath == "" && keyID == "" && teamID == "" {
		return nil, nil
	}
	if keyPath == "" || keyID == "" || teamID == "" || topic == "" {
		return nil, errors.New("APNs requires a key file, key ID, team ID and topic")
	}
	endpoint := "https://api.sandbox.push.apple.com"
	switch environment {
	case "", "sandbox":
	case "production":
		endpoint = "https://api.push.apple.com"
	default:
		return nil, errors.New("APNs environment must be sandbox or production")
	}
	pem, err := os.ReadFile(keyPath)
	if err != nil {
		return nil, err
	}
	key, err := jwt.ParseECPrivateKeyFromPEM(pem)
	if err != nil {
		return nil, err
	}
	return &APNs{endpoint: endpoint, topic: topic, teamID: teamID, keyID: keyID, key: key,
		client: &http.Client{Timeout: 6 * time.Second}, queue: make(chan domain.HumanRequest, 128), tokens: tokens, logger: logger}, nil
}

func (a *APNs) Enqueue(item domain.HumanRequest) {
	select {
	case a.queue <- item:
	default:
		a.logger.Warn("APNs queue full", "request_id", item.ID)
	}
}

func (a *APNs) Run(ctx context.Context) {
	for {
		select {
		case <-ctx.Done():
			return
		case item := <-a.queue:
			tokens, err := a.tokens(ctx)
			if err != nil {
				a.logger.Error("APNs device lookup failed", "error", err)
				continue
			}
			for _, device := range tokens {
				if err := a.send(ctx, device, item); err != nil {
					a.logger.Warn("APNs send failed", "request_id", item.ID, "error", err)
				}
			}
		}
	}
}

// The queue worker owns the connection and reuses the provider token between sends.
func (a *APNs) send(ctx context.Context, device string, item domain.HumanRequest) error {
	if time.Since(a.issued) >= 50*time.Minute {
		now := time.Now()
		token := jwt.NewWithClaims(jwt.SigningMethodES256, jwt.MapClaims{"iss": a.teamID, "iat": now.Unix()})
		token.Header["kid"] = a.keyID
		bearer, err := token.SignedString(a.key)
		if err != nil {
			return err
		}
		a.bearer, a.issued = bearer, now
	}
	body, err := json.Marshal(map[string]any{"aps": map[string]any{"alert": map[string]string{"title": "CloseAI", "body": "有一条新问题待回复"}, "sound": "default"}, "request_id": item.ID})
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, a.endpoint+"/3/device/"+device, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("authorization", "bearer "+a.bearer)
	req.Header.Set("apns-topic", a.topic)
	req.Header.Set("apns-push-type", "alert")
	req.Header.Set("apns-priority", "10")
	req.Header.Set("apns-expiration", strconv.FormatInt(item.ExpiresAt, 10))
	resp, err := a.client.Do(req)
	if err != nil {
		var u *url.Error
		if errors.As(err, &u) {
			return u.Err
		}
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		var failure struct{ Reason string }
		_ = json.NewDecoder(io.LimitReader(resp.Body, 1024)).Decode(&failure)
		return fmt.Errorf("APNs returned %d %s", resp.StatusCode, failure.Reason)
	}
	return nil
}
