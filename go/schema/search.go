package schema

// GlobalSearchConfig describes the global search bar configuration on a Page.
type GlobalSearchConfig struct {
	Placeholder string `json:"placeholder,omitempty"`
}

// GlobalSearchHit is one record returned by GET {path}/_search.
type GlobalSearchHit struct {
	Resource      string `json:"resource"`
	ResourceLabel string `json:"resource_label"`
	Icon          Icon   `json:"icon,omitempty"`
	Key           string `json:"key"`
	Title         string `json:"title"`
	Subtitle      string `json:"subtitle,omitempty"`
	Href          string `json:"href"`
}

// GlobalSearchResponse is the JSON response of GET {path}/_search?q=.
type GlobalSearchResponse struct {
	Hits []GlobalSearchHit `json:"hits"`
}
