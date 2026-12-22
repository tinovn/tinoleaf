package tinoleaf

import (
	"fmt"
	"log/slog"
	"unicode/utf8"

	laravel "go.laravel.com"
	"go.laravel.com/config"
	"go.laravel.com/inertia"
	"go.laravel.com/routing"
)

// register checks the panel and installs its middleware and routes. Every call starts from the
// declarations again, so the framework may call it more than once.
func (p *Panel[U]) register(app *laravel.Registrar, all []AnyPanel) error {
	cp, err := p.checkPanel()
	if err != nil {
		return err
	}
	p.all = all
	// Sign-in counters live in the cache: a store that keeps nothing would let every attempt through.
	switch store := app.Config().Cache.Store; store {
	case "discard":
		return fmt.Errorf("Tinoleaf panel `%s`: the cache store is `discard`, which keeps no sign-in counter. Set CACHE_STORE to database or redis.", p.id)
	case "memory":
		slog.Warn("tinoleaf: the cache store is memory; sign-in counters are lost on restart and not shared between servers. Use database or redis in production.", "panel", p.id)
	}
	// Reset links are signed with APP_KEY: a short one would let anybody forge them. A missing key does not
	// stop the start, so that key:generate can run on a fresh install; the reset endpoints then answer 500.
	if length := utf8.RuneCountInString(app.Config().App.Key); p.passwordReset != nil && length > 0 && length < 32 {
		return fmt.Errorf("Tinoleaf panel `%s`: PasswordReset signs its links with APP_KEY, which is shorter than 32 characters; run key:generate --force.", p.id)
	}
	p.runtime = cp.resources
	p.customPages = cp.customPages
	p.clusters = cp.clusters
	p.resourceCluster = cp.resourceCluster
	p.customPageCluster = cp.customPageCluster

	app.Middleware(func(m *laravel.Middleware) {
		m.Global.Prepend(securityHeaders{path: p.path})
		m.Web.Prepend(securityHeaders{path: p.path})
	})
	app.Web(func(route *routing.Router, _ *config.Config) {
		name := "tinoleaf." + p.id + "."
		route.Prefix(p.path).Without(inertia.Middleware{}).Group(func(panel *routing.Router) {
			panel.JSON().Group(func(api *routing.Router) {
				api.Post("/_login", p.login).Name(name + "sign-in")
				if p.twoFactorOn() {
					api.Post("/_login/2fa", p.loginTwoFactor).Name(name + "sign-in.two-factor")
				}
				api.Post("/_logout", p.logout).Name(name + "sign-out")
				// Always routed, so that a panel without it answers 404 rather than the shell's 405.
				api.Post("/_forgot-password", p.forgotPassword).Name(name + "password.forgot")
				api.Post("/_reset-password", p.resetPassword).Name(name + "password.reset")
				api.Middleware(panelAccess[U]{panel: p}).Group(func(api *routing.Router) {
					api.Get("/_me", p.me).Name(name + "me")
					if p.profile != nil {
						api.Post("/_profile/password", p.changePassword).Name(name + "profile.password")
						api.Post("/_profile/2fa/setup", p.twoFactorSetup).Name(name + "profile.two-factor.setup")
						api.Post("/_profile/2fa/confirm", p.twoFactorConfirm).Name(name + "profile.two-factor.confirm")
						api.Post("/_profile/2fa/recovery-codes", p.recoveryCodes).Name(name + "profile.two-factor.recovery-codes")
						api.Delete("/_profile/2fa", p.twoFactorDisable).Name(name + "profile.two-factor.disable")
						api.Get("/_profile/sessions", p.sessions).Name(name + "profile.sessions")
						api.Post("/_profile/sessions/revoke-others", p.revokeOtherSessions).Name(name + "profile.sessions.revoke-others")
					}
					api.Middleware(validationLocale[U]{panel: p}).Group(func(data *routing.Router) {
						data.Get("/_schema", p.schemaPage).Name(name + "schema")
						data.Get("/_rows/{resource}", p.rowsOf).Name(name + "rows")
						data.Post("/_records/{resource}", p.storeIn).Name(name + "records.store")
						data.Post("/_records/{resource}/_reorder", p.reorderIn).Name(name + "records.reorder")
						data.Get("/_records/{resource}/{key}", p.recordOf).Name(name + "records.show")
						data.Get("/_infolist/{resource}/{key}", p.infolistOf).Name(name + "infolist")
						data.Patch("/_records/{resource}/{key}/_cell", p.updateCellIn).Name(name + "records.cell")
						data.Patch("/_records/{resource}/{key}", p.updateIn).Name(name + "records.update")
						data.Delete("/_records/{resource}/{key}", p.destroyIn).Name(name + "records.destroy")
						data.Post("/_action/{resource}/{action}", p.actionOn).Name(name + "action")
						data.Get("/_options/{resource}/{name}", p.optionsOf).Name(name + "options")
						data.Post("/_options/{resource}/{field_path}", p.optionsPostOf).Name(name + "options.post")
						data.Get("/_widgets/{id}", p.widgetData).Name(name + "widgets")
						data.Get("/_search", p.globalSearch).Name(name + "search")
						data.Get("/_export/{resource}", p.exportCSV).Name(name + "export")
						data.Get("/_import/{resource}/template", p.importTemplate).Name(name + "import.template")
						data.Post("/_import/{resource}", p.importCSV).Name(name + "import")
						data.Post("/_uploads/{resource}/{field}", p.stageUpload).Name(name + "uploads.store")
						data.Get("/_uploads/{id}", p.showStaged).Name(name + "uploads.show")
						data.Get("/_files/{resource}/{key}/{field}", p.showFile).Name(name + "files.show")
						data.Get("/_notifications", p.notificationsList).Name(name + "notifications")
						data.Post("/_notifications/read-all", p.notificationsReadAll).Name(name + "notifications.read-all")
						data.Post("/_notifications/{id}/read", p.notificationRead).Name(name + "notifications.read")
						data.Get("/_table-preferences/{table_key}", p.tablePreferencesShow).Name(name + "table-preferences.show")
						data.Put("/_table-preferences/{table_key}", p.tablePreferencesUpdate).Name(name + "table-preferences.update")
						data.Delete("/_table-preferences/{table_key}", p.tablePreferencesDestroy).Name(name + "table-preferences.destroy")
						data.Get("/_tab-counts/{resource}", p.tabCountsOf).Name(name + "tab-counts")
						data.Get("/_list-kpis/{resource}", p.listKPIsOf).Name(name + "list-kpis")
						data.Get("/_views/{resource}", p.savedViewsIndex).Name(name + "views.index")
						data.Post("/_views/{resource}", p.savedViewsStore).Name(name + "views.store")
						data.Patch("/_views/{resource}/{id}", p.savedViewsUpdate).Name(name + "views.update")
						data.Delete("/_views/{resource}/{id}", p.savedViewsDestroy).Name(name + "views.destroy")
						pages := "/_pages/{page}"
						data.Get(pages+"/_tables/{block}", p.customPageTableRows).Name(name + "pages.tables")
						data.Get(pages+"/_forms/{block}", p.customPageFormShow).Name(name + "pages.forms.show")
						data.Put(pages+"/_forms/{block}", p.customPageFormSave).Name(name + "pages.forms.save")
						data.Get(pages+"/_forms/{block}/_options/{field}", p.customPageFormOptions).Name(name + "pages.forms.options")
						data.Post(pages+"/_forms/{block}/_options/{field_path}", p.customPageFormOptionsPost).Name(name + "pages.forms.options.post")
						data.Post(pages+"/_actions/{action}", p.customPageAction).Name(name + "pages.actions")
						// On a child's route the child's key is {key}, as on its own _records route, so an Ignore(key)
						// rule of the child's input leaves the child itself out.
						relations := "/_relations/{resource}/{parent}/{relation}"
						data.Get(relations+"/_rows", p.relationOn("rows")).Name(name + "relations.rows")
						data.Post(relations+"/_records", p.relationOn("create")).Name(name + "relations.store")
						data.Patch(relations+"/_records/{key}", p.relationOn("update")).Name(name + "relations.update")
						data.Delete(relations+"/_records/{key}", p.relationOn("delete")).Name(name + "relations.destroy")
						data.Post(relations+"/_reorder", p.relationOn("reorder")).Name(name + "relations.reorder")
						data.Get(relations+"/_attach-options", p.relationOn("attach-options")).Name(name + "relations.attach-options")
						data.Post(relations+"/_attach", p.relationOn("attach")).Name(name + "relations.attach")
						data.Post(relations+"/_detach", p.relationOn("detach")).Name(name + "relations.detach")
					})
				})
			})
			panel.Get("", p.shell).Name(name + "home")
			panel.Get("/{rest...}", p.shell).Name(name + "page")
		})
	})
	return nil
}
