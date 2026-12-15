package commands

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"go.laravel.com/console"

	"github.com/tinovn/tinoleaf/go/internal/commands/modelparse"
)

// golden compares got with testdata/<name>; TINOLEAF_BLESS=1 rewrites the file.
func golden(t *testing.T, name, got string) {
	t.Helper()
	path := filepath.Join("testdata", name)
	if os.Getenv("TINOLEAF_BLESS") == "1" {
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(got), 0o644); err != nil {
			t.Fatal(err)
		}
		return
	}
	want, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("%v (run with TINOLEAF_BLESS=1 to write it)", err)
	}
	if string(want) != got {
		t.Errorf("%s differs from the generated code:\n%s", path, got)
	}
}

// userModel writes a models/user.go with fields and parses it.
func userModel(t *testing.T, fields string) *modelparse.Model {
	t.Helper()
	dir := t.TempDir()
	src := "package models\n\nimport \"time\"\n\nvar _ time.Time\n\ntype User struct {\n" + fields + "\n}\n"
	if err := os.WriteFile(filepath.Join(dir, "user.go"), []byte(src), 0o644); err != nil {
		t.Fatal(err)
	}
	m, err := modelparse.Parse(dir, "User")
	if err != nil {
		t.Fatal(err)
	}
	return m
}

const starterUser = `	ID              int64      ` + "`json:\"id\"`" + `
	Name            string     ` + "`json:\"name\"`" + `
	Email           string     ` + "`json:\"email\"`" + `
	EmailVerifiedAt *time.Time ` + "`json:\"email_verified_at\"`" + `
	Password        string     ` + "`json:\"-\"`" + `
	RememberToken   *string    ` + "`json:\"-\"`" + `
	CreatedAt       time.Time  ` + "`json:\"created_at\"`" + `
	UpdatedAt       time.Time  ` + "`json:\"updated_at\"`"

func TestInstallWritesSafeDefaults(t *testing.T) {
	cases := map[string]struct {
		user     *modelparse.Model
		lang     Lang
		warnings []string
	}{
		"admin-flag": {userModel(t, starterUser+"\n\tIsAdmin bool `json:\"is_admin\"`\n\tIsLocked bool\n\tBannedAt *time.Time\n\tTwoFactorSecret *string"), Vi, nil},
		"emails":     {userModel(t, starterUser), En, []string{"nobody may use the panel yet"}},
		"unknown":    {nil, Vi, []string{"Không đọc được User", "LoginGuard cho mọi người qua"}},
		"odd-guards": {userModel(t, starterUser+"\n\tIsAdmin *bool\n\tLockedAt bool\n\tTeamID int64"), En, []string{"User.LockedAt is not a pointer", "nobody may use the panel yet"}},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			files, err := installFiles("/quan-tri", "Tiệm \"Lá\"", "example.com/shop", tc.user, tc.lang)
			if err != nil {
				t.Fatal(err)
			}
			golden(t, "install/"+name+"/admin/panel.go.golden", files.panel)
			golden(t, "install/"+name+"/policies/admin.go.golden", files.adminPolicy)
			golden(t, "install/"+name+"/admin/panel_test.go.golden", files.test)
			golden(t, "install/"+name+"/commands/make_tinoleaf_user.go.golden", files.makeUser)
			all := strings.Join(files.warnings, "\n")
			for _, w := range tc.warnings {
				if !strings.Contains(all, w) {
					t.Errorf("warnings %q lack %q", all, w)
				}
			}
		})
	}
}

func TestWriteNewNeverOverwrites(t *testing.T) {
	base := t.TempDir()
	var out, errs bytes.Buffer
	c := console.New(strings.NewReader(""), &out, &errs)
	written, err := writeNew(c, Vi, base, "admin/panel.go", "package admin\n")
	if err != nil || !written {
		t.Fatalf("first write: %v %v", written, err)
	}
	written, err = writeNew(c, Vi, base, "admin/panel.go", "package other\n")
	if err != nil || written {
		t.Fatalf("second write: %v %v", written, err)
	}
	if data, _ := os.ReadFile(filepath.Join(base, "admin/panel.go")); string(data) != "package admin\n" {
		t.Errorf("overwritten: %q", data)
	}
	if !strings.Contains(out.String(), "package other") {
		t.Errorf("the new contents are not printed: %q", out.String())
	}
	// A dangling link is not followed.
	target := filepath.Join(base, "elsewhere.go")
	if err := os.Symlink(target, filepath.Join(base, "admin/link.go")); err != nil {
		t.Fatal(err)
	}
	if written, err := writeNew(c, Vi, base, "admin/link.go", "package admin\n"); err != nil || written {
		t.Fatalf("dangling link: %v %v", written, err)
	}
	if _, err := os.Stat(target); !os.IsNotExist(err) {
		t.Errorf("the link's target was created")
	}
}

func TestThePolicyRefusesEverything(t *testing.T) {
	for _, lang := range []Lang{Vi, En} {
		got, err := policyFile("example.com/shop", "OrderItem", false, lang)
		if err != nil {
			t.Fatal(err)
		}
		golden(t, "policy/order_item_"+string(lang)+".go.golden", got)
		if n := strings.Count(got, "return auth.Allow(false)"); n != 5 || strings.Contains(got, "auth.Allow(true)") {
			t.Errorf("%s: %d refusals", lang, n)
		}
	}
}
