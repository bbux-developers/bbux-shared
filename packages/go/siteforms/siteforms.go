package siteforms

const (
	PathPrefix     = "/_bbux/forms/"
	HoneypotField  = "_hp"
	PageField      = "_page"
	TurnstileField = "cf-turnstile-response"
)

type FieldType string

const (
	FieldText     FieldType = "text"
	FieldTextarea FieldType = "textarea"
	FieldEmail    FieldType = "email"
	FieldTel      FieldType = "tel"
	FieldURL      FieldType = "url"
	FieldNumber   FieldType = "number"
	FieldCheckbox FieldType = "checkbox"
	FieldDate     FieldType = "date"
	FieldDateTime FieldType = "datetime"
	FieldSelect   FieldType = "select"
	FieldFile     FieldType = "file"
	FieldGroup    FieldType = "group"
	FieldRepeater FieldType = "repeater"
)

type Result struct {
	OK       bool              `json:"ok"`
	ID       string            `json:"id,omitempty"`
	Message  string            `json:"message,omitempty"`
	HTML     string            `json:"messageHtml,omitempty"`
	Redirect string            `json:"redirect,omitempty"`
	Errors   map[string]string `json:"errors,omitempty"`
}

type Field struct {
	Name        string    `json:"name"`
	Label       string    `json:"label"`
	Type        FieldType `json:"type"`
	Required    bool      `json:"required"`
	Placeholder string    `json:"placeholder,omitempty"`
	Description string    `json:"description,omitempty"`
	Options     []string  `json:"options,omitempty"`
	Multiple    bool      `json:"multiple,omitempty"`
	Width       int       `json:"width,omitempty"`
	MinItems    *int      `json:"minItems,omitempty"`
	MaxItems    *int      `json:"maxItems,omitempty"`
	AddLabel    string    `json:"addLabel,omitempty"`
	Fields      []Field   `json:"fields,omitempty"`
}

type Turnstile struct {
	SiteKey string `json:"siteKey"`
}

type Form struct {
	Key       string     `json:"key"`
	Title     string     `json:"title"`
	Fields    []Field    `json:"fields"`
	Turnstile *Turnstile `json:"turnstile,omitempty"`
}

type FormOption struct {
	Value string `json:"value"`
	Label string `json:"label"`
}

type FormList struct {
	Options []FormOption `json:"options"`
}
