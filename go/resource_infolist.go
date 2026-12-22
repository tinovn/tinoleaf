package tinoleaf

import "go.laravel.com/web"

// infolistRecord answers GET {path}/_infolist/{resource}/{key} (schema/v1/http-contract.md). A resource without
// an infolist has no view page (404, before the record is read); the record is read like _records
// (CanViewAny, then Query(user), then CanView), so one outside the user's scope is 404 and one they may not
// view is 403. Only the declared entries leave the server; relationship titles come through the related
// resource's CanViewAny and Query(user).
func (c *compiledResource[M, U]) infolistRecord(r *web.Request, p *Panel[U], user *U, raw string) *web.Response {
	if c.m.infolistSchema() == nil {
		return web.Fail(errNotFound)
	}
	record, can, err := c.viewableRecord(r, user, raw)
	if err != nil {
		return web.Fail(err)
	}
	out, err := c.projectInfolistRecord(r, p, user, record, can)
	if err != nil {
		return web.Fail(err)
	}
	if c.m.conflictCheck {
		ver, err := c.computeRecordVersion(r, p.id, record)
		if err != nil {
			return web.Fail(err)
		}
		out.Version = ver
	}
	return web.JSON(out)
}
