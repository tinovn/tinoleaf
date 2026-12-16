package migrations

import (
	"context"

	tinoleaf "github.com/tinovn/tinoleaf/go"
)

// createTinoleafTwoFactorTable keeps two-step sign-in of the profile page: the encrypted secret and the hashed
// recovery codes.
func createTinoleafTwoFactorTable(ctx context.Context) error {
	return tinoleaf.CreateTwoFactorTable(ctx)
}
