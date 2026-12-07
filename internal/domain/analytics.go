package domain

type AnalyticsBucket struct {
	UnidentifiedGuestRequests int    `json:"unidentified_guest_requests"`
	Start                     string `json:"start"`
	Requests                  int    `json:"requests"`
	Visitors                  int    `json:"visitors"`
}

type Analytics struct {
	Days                      int               `json:"days"`
	Timezone                  string            `json:"timezone"`
	Start                     string            `json:"start"`
	AsOf                      string            `json:"as_of"`
	Requests                  int               `json:"requests"`
	Visitors                  int               `json:"visitors"`
	ReturningVisitors         int               `json:"returning_visitors"`
	UnidentifiedGuestRequests int               `json:"unidentified_guest_requests"`
	FirstReplySamples         int               `json:"first_reply_samples"`
	MedianFirstReplyMS        *int64            `json:"median_first_reply_ms"`
	Outcomes                  map[string]int    `json:"outcomes"`
	Sources                   map[string]int    `json:"sources"`
	Trend                     []AnalyticsBucket `json:"trend"`
}
