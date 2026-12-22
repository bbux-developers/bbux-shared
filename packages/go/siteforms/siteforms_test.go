package siteforms

import (
	"encoding/json"
	"testing"
)

func TestResultWireNames(t *testing.T) {
	b, err := json.Marshal(Result{OK: true, ID: "7", Message: "Thanks", HTML: "Thanks!", Redirect: "/done", Errors: map[string]string{"email": "is required"}})
	if err != nil {
		t.Fatal(err)
	}
	want := `{"ok":true,"id":"7","message":"Thanks","messageHtml":"Thanks!","redirect":"/done","errors":{"email":"is required"}}`
	if string(b) != want {
		t.Fatalf("got %s\nwant %s", b, want)
	}
}

func TestFormOmitsTurnstileWhenOff(t *testing.T) {
	b, _ := json.Marshal(Form{Key: "enquiry", Title: "Enquiry", Fields: []Field{}})
	if string(b) != `{"key":"enquiry","title":"Enquiry","fields":[]}` {
		t.Fatalf("got %s", b)
	}
}
