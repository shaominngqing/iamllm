package notification

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"closeai/internal/domain"
	"github.com/golang-jwt/jwt/v5"
)

func TestAPNsSendsAlertWithPrivateTextOmitted(t *testing.T) {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" || r.URL.Path != "/3/device/0102" || r.Header.Get("apns-topic") != "dev.example.app" || r.Header.Get("apns-push-type") != "alert" {
			t.Errorf("incorrect APNs request")
		}
		token, err := jwt.Parse(strings.TrimPrefix(r.Header.Get("Authorization"), "bearer "), func(token *jwt.Token) (any, error) { return &key.PublicKey, nil }, jwt.WithValidMethods([]string{"ES256"}), jwt.WithIssuer("test-team"))
		if err != nil || token.Header["kid"] != "test-key" {
			t.Errorf("invalid provider credential: %v", err)
		}
		var body struct {
			RequestID string `json:"request_id"`
			APS       struct {
				Alert struct{ Body string }
				Sound string
			}
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.RequestID != "req-1" || body.APS.Alert.Body != "有一条新问题待回复" || body.APS.Sound != "default" {
			t.Errorf("unexpected alert: %+v %v", body, err)
		}
	}))
	defer server.Close()
	a := APNs{endpoint: server.URL, client: server.Client(), topic: "dev.example.app", teamID: "test-team", keyID: "test-key", key: key}
	if err := a.send(context.Background(), "0102", domain.HumanRequest{ID: "req-1", Preview: "private text", ExpiresAt: time.Now().Add(time.Minute).Unix()}); err != nil {
		t.Fatal(err)
	}
}
