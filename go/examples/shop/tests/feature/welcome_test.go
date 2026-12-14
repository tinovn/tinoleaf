package feature_test

import (
	"testing"

	laravel "go.laravel.com"

	"github.com/tinovn/tinoleaf/go/examples/shop/tests"
)

func TestTheWelcomePageRenders(t *testing.T) {
	client := tests.New(t)

	client.Get("/").AssertOK().AssertInertia("Welcome").AssertProp("laravelVersion", laravel.Version)
}
