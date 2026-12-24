# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [0.4.5] - 2026-12-25

Columns that a laptop has no room for (`schema/v1` `1.25`, additive).

### Added

- **`Breakpoint::Xl`** (Rust and PHP, Go `BreakpointXl`): `hide_below` can leave a column out of a table below 1280 px (`schema/v1` `1.25`), for tables that are too wide on a laptop. The column stays on the cards of a phone, in the CSV file, and in the column menu, where a user who turns it on sees it at every width. That choice is kept in the browser. `Md` and `Lg` are unchanged.

## [go/v0.4.5] - 2026-12-25

The Laravel Go version (`schema/v1` `1.25`, same HTTP contract, byte-identical `go/dist`).

### Added

- **`BreakpointXl`** for `HideBelow`: leaves a column out of a table below 1280 px, as in `0.4.5`.

## [0.4.4] - 2026-12-24

A table search that cannot answer says so (`schema/v1` stays at `1.24`).

### Added

- **`Table::try_search_using(|query, text| ..)`** (Rust): `search_using` for a search that may fail, such as one on an index that is still loading. An error is shown as an error with a button to try again, never as "No results", and stops a CSV export. The user reads the text of a `UserMessage`; the details of any other error go to the log only. `search_using` is unchanged.

### Fixed

- **A list that could not be loaded again** no longer keeps the total and the ticked rows of the answer before it.

## [go/v0.4.4] - 2026-12-24

The Laravel Go version (`schema/v1` `1.24`, same HTTP contract, byte-identical `go/dist`).

### Fixed

- The renderer of `0.4.4`: a list that could not be loaded again no longer keeps the total and the ticked rows of the answer before it.

## [0.4.3] - 2026-12-24

One look for the tabs of a whole group, room for the second line of a table cell, and records in the trash that can only be read (`schema/v1` `1.24`, additive).

### Added

- **`TextColumn::min_width(px)`** (Rust, Go `MinWidth`, PHP `minWidth`): keeps a text column at least 80 to 600 px wide in a table (`schema/v1` `1.24`). The second line gets the same room, so a long email address under a name is no longer cut while other columns have space.
- **`Panel::flush_tabs()`** (Rust): every group of page tabs is the same bar along the edges of the frame, 56 px high, above lists and custom pages alike. The pages of one record leave the tabs of their group out, as before. The bar keeps its place while the page scrolls and while the next one loads. Without it nothing changes. Go `FlushTabs` and PHP `flushTabs` send the same field; groups of page tabs themselves are declared only in Rust so far.

### Fixed

- **The page of a record in the trash no longer offers custom actions that run**, on all three servers. They take only records outside the trash, so pressing one answered 404. Links stay, and the others are back once the record is restored.
- **No empty strip for saved views that are not there:** a table with saved views but no preset tabs left room for them before the first one was saved, which moved the "Filters" button 10 px to the right, or added 10 px under the search box.
- **The relations of a record in the trash can no longer be written** (Rust, Go, PHP): adding, editing, deleting, sorting, attaching, or detaching a child answers `409` and asks to restore the record first. The panel no longer offers these buttons there.
- **The edit page of a record in the trash can only be read** until the record is restored. Before, the form opened as usual and saving was refused.
- **Documentation:** a text in the advanced filters has at most 200 characters, not 255 or 100.

## [go/v0.4.3] - 2026-12-24

The Laravel Go version (`schema/v1` `1.24`, same HTTP contract, byte-identical `go/dist`).

### Added

- `TextColumn.MinWidth(px)` and `Panel.FlushTabs()`, as in `0.4.3`. Groups of page tabs themselves are declared only in the Rust version so far.

### Fixed

- The relations of a record in the trash can no longer be written, its edit page can only be read, and its pages no longer offer custom actions that run, as in `0.4.3`.
- The renderer of `0.4.3`.

## [0.4.2] - 2026-12-24

Record pages with a header, key facts, and tabs, calmer tables on every screen, and more room for React components of the application (`schema/v1` `1.23`, additive).

### Added

- **`.note(|record, today| ..)` on every column** (Rust): a short text under the cell, with an optional color, such as "3 days left". `today` is the date in the panel's time zone. CSV exports leave it out.
- **`TextColumn::description_related(key, title)`** (Rust): the title of another `belongs_to` record as the second line, such as the company under the customer. Titles load in one query for the page, within what the user may see.
- **`TextColumn::tile(|record, today| ..)`** (Rust): an icon tile before the first column.
- **`Resource::record_title()`** (Rust): what names a record on its pages, in breadcrumbs, delete dialogs, row labels, and global search: `RecordTitle::new().related(Report::person_id, Person::name).column(Report::day)` gives "Trần Thu Hà, 21/12/2026".
- **`HeaderAction::url(..)`** (Rust): a page-header button that opens a path of the app, with its query, or an `https://` address in a new tab. `can_run` still decides who sees it.
- **`TextColumn::month()` and `MonthFilter`** (Rust): a text column holding `2026-11` shows `11/2026`, and its filter is a month picker. Sorting, filtering, and CSV keep the stored value.
- **`TextColumn::lines(n)`** (Rust, Go `Lines`, PHP `lines`): a column that must be read, such as the content of a bank transfer, wraps by words up to 2 to 4 lines, with the whole text on hover, tap, or focus. Other text columns keep to one line.
- **`.date_only()` and `.time_only()` on `DateColumn` and `DateEntry`** (Rust): show one part of a timestamp in the panel's time zone. Sorting, filters, and CSV files keep the whole value, and a time shows its date on hover.
- **Links to other sites from table cells and view pages** (Rust `.external_url()`, Go `.ExternalURL()`, PHP `->externalUrl()`): with `.url(..)`, a complete `https://` address opens in a new tab with a mark that it leaves the panel. `.external_url_with_http()` also lets `http://` through. `javascript:`, `data:`, broken addresses, and those with a user name or password stay plain text, and the log says which column dropped one.
- **The header of a record page** (Rust): `Infolist::tile(..)`, `.badge(BadgeEntry)`, and `.subtitle(..)` put an icon tile, the status, and a second line around the name. `.facts([..])` shows three to five values in a strip under it, each with an optional colored note.
- **`Infolist::hide_empty()`** (Rust): entries without a value are left out, and cards with nothing left.
- **Relations among the cards of a record** (Rust): `.compact()` and `.compact_aside()` draw a short list with its count, in the main or the side column of the view page. `Infolist::relation_tabs()` turns the other relations into tabs of the page, after an "Overview" tab that holds the facts and the cards of the record.
- **Numbers on relation tabs from the start** (Rust): once a record page stands, one request (`_relation-counts/{resource}/{key}`) counts the rows of every tab. A relation the user may not list has no tab and no number.
- **The first rows of a tab in the overview** (Rust): `.preview(3)` on a relation keeps its tab and also shows its first rows, 1 to 10, in the main column of the overview, with the count and a "View all" button. Opening the tab reuses those rows.
- **`RelationManager::app(name, component, props)`** (Rust): a React component of the application as a tab of the record page, or as a card below the record without tabs. `.visible(|record, user| ..)` decides who gets the tab and its props. The code loads when the tab is opened, and `setCount` in `AppBlockProps` puts a number on it.
- **`Panel::empty_entry_text(..)`** (Rust, Go `EmptyEntryText`, PHP `emptyEntryText`): the text of entries without a value on record pages, for the whole panel. `TextEntry::placeholder` still wins; the default stays a dash.
- **`useRouter().refresh()`** for React components of the application: the record, lists, counts, and props of the open page are loaded again in place. Nothing is taken down, so tabs, scrolling, and typed text are kept.
- **`TabRowActions`** for React components of the application: puts their buttons at the end of the row of page tabs above the page, after the last tab. On a page without such a row they appear in place.
- **Blocks about another record** (Rust): `InfolistSection::related(Service::person_id, Person::name)` shows the customer of a service on its view page, with every kind of entry. `.lead(..)` opens the block with initials, name, and a second line, and `.lead_related(Person::company_id, Company::name)` takes that line from a linked record the user may view; `.link(text, |record| ..)` puts a link at the end of the title row of any section. The record is read through its resource: `can_view_any`, `query(user)`, and `can_view`. When it does not exist or the user may not view it, the block is left out and the answer is the same in both cases. Blocks and facts about one record load it once.
- **`Fact::related(key, entry)`** (Rust): a fact read from another record, such as a total kept in a database view, with its own `.note(|record, today| ..)`.
- **`TextEntry::display(|record| ..)`** (Rust): text built on the server in place of the value, such as a masked phone number. The value is never sent.
- **`.color(|record, today| ..)`** on `TextEntry`, `NumberEntry`, `MoneyEntry`, and `DateEntry` (Rust): colors the value for this record, such as red while there is a debt.
- **`Action::external_url()`** (Rust): with `.url(..)`, a button or row action of a record opens an `https://` address in a new tab, by the rule of `TextEntry::external_url`.
- **`RelationManager::siblings(name, parent_column, child_column)`** (Rust): a view-only list of the records that share a value with the open one, such as the other orders of its customer.
- **`FilterField::text(..).contains_using(|text| ..)`** (Rust): answers "contains" in the advanced filters of a table with your own condition, such as one on an indexed search column, the way `Table::search_using` does for the search box.
- **Go and PHP:** types for the other new `schema/v1` `1.23` fields. `docs/parity.md` lists what has no builder there yet.

### Upgrading an application with its own React components

The panel's own pages need nothing. In components that use `PageTabs` of `@tinoleaf/renderer/tino-ui`:

- **Give `surface="panel"`** to every row of tabs that stands on a white background: inside a card, a drawer, a dialog, or the head of a chat. Without it the row draws a white bar of its own inside the white one.
- **Remove classes that reshape the old tabs**, such as `[&_[role=tab]]:h-…`, `[&_[role=tab]:first-child]:pl-0!`, `[&_[role=tablist]]:-ml-3`, and `[&_[role=tablist]]:border-b-0`. `className="mb-0"` now works without `!`.
- **Give every tab of a row an `icon`, or none.** Icons are hidden below 640 px.
- **Tests and screenshots** that name the old classes (`h-11`, `rounded-t-lg`, `bg-brand-fill`) or show tabs change. Props, ARIA roles, and keys do not.
- **After a component changes the data of its page**, call `useRouter().refresh()` instead of reloading the page.

### Security

- **Strangers can no longer lock someone out of their own browser** (Rust). The limits by account (5 wrong passwords from one address in 15 minutes, 50 from anywhere in an hour, 5 codes in 5 minutes) also stopped the owner when a colleague behind the same address, or someone who only knew the email, used them up. A finished sign-in now sends an encrypted cookie, `tinoleaf_{panel}_known`, that lasts 180 days and holds the last five accounts. A browser with it has its own 10 wrong passwords in 15 minutes, and as many codes, for those accounts. The limit by address still applies, and other browsers are counted as before. The cookie signs no one in. Go and PHP are unchanged.
- **A record in the trash can no longer be edited** (Rust, Go, PHP). On a resource with soft deletes and without the conflict check, `PATCH` of the record, or of a child among its parent's relations, still saved it; the answer is now `403`, as with the conflict check. Editing one cell and custom actions already skipped the trash. The view page hides "Edit" until the record is restored.

### Changed

- **Rust: `RelationManager::kind()` and `RelationManager::schema(..)` return an `Option`**, `None` for a component of the application. Only code that inspects a relation manager is affected.
- **Page tabs have a new look** (tino-ui `2.24.2`): a white bar with rounded corners around the tabs, and a pale pill that slides to the open one, instead of an underline across the page. Tabs of a group of pages show the icons of their pages.
- **The view page has a main button without Edit:** when the user may not edit the record, the first header action with `Color::Success` is drawn as the main button.
- **Above a page that fills the frame, the row of page tabs is a toolbar:** 56 px high, from edge to edge, with a line under it, instead of a white bar floating over the gray. Other pages keep the bar.
- **The pages of one record no longer show the tabs of their menu group.** The record has its own tabs, and the trail above its name leads back to the list. Lists and custom pages of the group keep the row.
- **Facts of a record show their note under the value**, and every cell of the strip has the same height.
- **Cards of a relation have no icon beside the title,** like the other cards of a record. The icon stays on a card without rows.
- **Tables in a group of page tabs have no second title.** The number of records stands beside the open tab, and the page's buttons join the row of the search box. The heading stays for screen readers. A tab with nothing to count shows no pill.
- **On phones the table toolbar is one row:** search, then round buttons for filters (date ranges included), table settings, and a "More" menu with the secondary buttons. An empty cell of a row card drops its label, and record pages show one way back instead of the breadcrumb.
- **One toolbar row inside a group of page tabs:** the search box, the table's own tabs as pills with their counts, one "Filters" button holding every filter, date ranges too, and round buttons for the rest. Active filters stay below as removable chips. A table on its own page keeps its underlined tabs. When one row is too short, the pills take a row of their own below, which scrolls sideways.
- **Text columns give way in a tight table:** a long company name ends in an ellipsis, with the whole text on hover, before the table gets a scroll bar. Seven columns fit a 1440 px screen. Codes, months, and text with a copy button are never cut.
- **A cut text column stays on one line:** with `.limit(n)` in a narrow column the text no longer breaks in the middle of a word onto a second line.
- **Row cards on phones show more text:** links, cells edited in place, and choices wrap by words up to three lines instead of ending after one.
- **Rows with a second line are about 60 px high**, and a row whose only action is to open ends in an arrow instead of a menu of one item.
- **The first column of every table is bold**, with or without a second line: text, links, choices in plain words, dates, numbers, and months. When a user moves another column to the front, that one becomes bold. Labels and switches keep their look.
- **Names in the first text column stay on one line**, cut with an ellipsis and shown in full on hover.
- **Rust: records are named by the first column a person can read**, including dates, badge labels, and titles of related records. A UUID or ULID key is never shown; a record with nothing readable is named by its resource alone.
- **Vietnamese on screen has one spelling:** the panel, its messages, and validation errors in Rust, Go, and PHP write "Xóa", "Hủy", "khóa", and "tùy", no longer "Xoá", "Huỷ", "khoá", and "tuỳ". Tests of an application that look for the old words need the new ones.
- **Sorting by a related column is several times faster on large tables.** Rust joins the related titles once instead of looking each one up twice: 200,000 rows on PostgreSQL went from 1.2 s to 0.2 s. PHP looks each title up once; Go does so except for descending order on PostgreSQL.
- **Rust: the totals under a table are computed while its rows load**, not after them.

### Fixed

- **Empty cells come last when a column is sorted from largest to smallest** (Rust, Go, PHP), on PostgreSQL too, in lists, CSV exports, saved views, and related tables. PostgreSQL gets `DESC NULLS LAST`, only for columns that may be NULL. On a large table, declare the index the same way: `(due_on DESC NULLS LAST, id DESC)`.
- **Renderer:** a page the user may not open, or that does not exist, keeps the menu and the top bar, and links to the home page. Before, both were empty when such an address was opened directly.
- **Rust: `.month()` with `.editable()` or `.relationship(..)` is refused when the panel boots**, as documented. Before, only a masked month was.
- **Renderer:** an empty cell that can be edited in the table is blank like the others, without a dash. On phones it keeps a pencil.
- **Renderer:** in Vietnamese the table settings are spelled "Tùy chỉnh bảng".
- **Renderer:** in Vietnamese, the count under the page title uses the name of one record ("3 ảnh"), as the table footer does.

## [go/v0.4.2] - 2026-12-24

The Laravel Go version (`schema/v1` `1.23`, same HTTP contract, byte-identical `go/dist`).

### Added

- `TextColumn.Lines(n)`, `.ExternalURL()` and `.ExternalURLWithHTTP()` on text columns and entries, and `Panel.EmptyEntryText(..)`, as in `0.4.2`.
- Types for the other new schema fields. The builders for them exist only in the Rust version (`docs/parity.md`).

### Security

- A record in the trash can no longer be edited, as in `0.4.2`.

### Changed

- The renderer of `0.4.2`, one spelling of Vietnamese in messages, and faster sorting by a related column.

### Fixed

- Empty cells come last when a column is sorted from largest to smallest, on PostgreSQL too.

## [0.4.1] - 2026-12-24

Large tables that search with their own index, switches in the table, calmer tables and menus, and writes through another service (`schema/v1` `1.22`, additive).

### Added

- **Writes without a transaction** (Rust): `const TRANSACTIONAL: bool = false;` on a `Resource`. Tinoleaf then opens no database transaction around `create`, `update`, `delete`, inline cell edits, custom actions, and trash actions, so no connection is held while they wait for the network. The checks keep their order. Nothing is undone when a write stops half-way: the write functions deal with that themselves. `Panel::check` refuses `import_csv(..)` on such a resource. Default: `true`, as before.
- **`CsvExport::on_exported(hook)`** (Rust): an `async fn(&User, ExportReport)` that runs once the file is complete and before it is sent. `ExportReport` has the row count, whether the masked columns hold full values, and the tab, search, filters, advanced filter, selected keys, and sort in use. When the hook returns an error, no file is sent.
- **`TableTab::default_sort(column, direction)`** (Rust): the order of the rows while a tab is open and the viewer has not clicked a column. The header arrow follows the open tab. Go and PHP have the type of the new field, `TableTabSpec.default_sort`.
- **Advanced filters relative to today** (Rust, Go, PHP): date fields can be filtered by "today", "has passed", "is upcoming", and "in the next N days". The server works out today in the panel's timezone; the browser sends only the operator and the number of days. "Upcoming" and "in the next N days" include today.
- **`Table::search_using(|query, text| ..)`** (Rust): searches a table with your own condition, such as an indexed `tsvector` column, in place of the accent folding of every searchable column. It narrows rows, totals, column summaries, and CSV exports, inside `query(user)`. The search box shows without any `.searchable()` column; a table that has both does not start. Counts on tabs still ignore the search, and the panel-wide search is unchanged. Go and PHP have the type of the new field, `Table.searchable`.
- **`Table::search_placeholder(text)`** (Rust): your own text in the empty search box, in place of the list of searchable columns.
- **`ToggleColumn::editable()`** (Rust, Go, PHP): press the switch in the table to save it, with the same request and checks as the other editable columns. The switch is locked while it saves and goes back when the server refuses. Rows the user may not edit keep the read-only switch. The form needs a `Toggle` of the same name.
- **`BadgeColumn::plain()` and `BadgeEntry::plain()`** (Rust, Go, PHP): the label as plain text, without the badge and its color, for kinds, groups, and cycles that are not a status.
- **`Panel::login_footer(text)`** (Rust): your own line at the bottom of the sign-in pages, or none with `None`. `LoginHero::title("")` and `LoginHero::text("")` now drop the default copy beside the form.
- **`Panel::hide_staff_badge()`** (Rust): `staff_area()` without the staff badge, on the top bar and the sign-in page.
- **`Panel::single_locale()`** (Rust): a panel in one language, without the language switch.

### Changed

- **Renderer:**
  - The first text column keeps the width of its text, up to 240 px, instead of shrinking to its longest word in tables with many columns. Phone cards are unchanged.
  - Counts in the menu keep the neutral fill of the frame; `badge_color` colors the number only. Tabs and the cluster column are unchanged.
  - Links in table cells are ink-colored text, underlined on hover, without a link icon. Downloads keep their icon.
  - Date range filters with presets no longer show their name twice.
  - The browser tab reads "Page · Panel".
  - Tables without a bulk action have no checkboxes, unless their columns have summaries, which also total the ticked rows. Exporting what the filters match stays in the page header.

### Fixed

- **Renderer:** `_me` is requested once after signing in, not twice.
- **Renderer:** a menu longer than the screen shows "More" and scrolls to the open item when the page opens, not only after a resize.

## [go/v0.4.1] - 2026-12-24

The Laravel Go version (`schema/v1` `1.22`, same HTTP contract, byte-identical `go/dist`).

### Added

- `ToggleColumn.Editable()`, `BadgeColumn.Plain()`, `BadgeEntry.Plain()`, and advanced filters relative to today, as in `0.4.1`.
- Types for the other new schema fields: a tab's own order, a table's own search and its text, and the sign-in options. The builders for them exist only in the Rust version.

### Changed

- The renderer of `0.4.1`.

## [0.4.0] - 2026-12-23

Host applications can plug their own React components, sign-in service, and content sources into a panel (`schema/v1` `1.21`, additive), on `laravel-rust` `0.5`.

### Added

- **React components of the app** (Rust): `CustomPage::app(component, props)` draws one on a custom page, `AppEntry` on a record's view page and in the quick view. The server builds the props for the current user. `CustomPage::full()` gives the page the whole area under the top bar.
- **Pages as tabs** (Rust): `Panel::tabs(slug, label, icon)` puts one item inside the open menu group and shows its pages as a row of tabs. It opens the first tab the user may see, adds up their badges, and hides when there is none. `Panel::cluster` is unchanged.
- **A home page per user** (Rust): `Panel::home(|user| ..)` returns the slug of the page each user starts on. The menu then has no dashboard item, and users who may not open that page start on the first item of their menu. The app does not start when the panel also has dashboard widgets.
- **Colors for menu counts** (Rust): `Resource::navigation_badge_color` and `CustomPage::navigation_badge_color`. A cluster or tab group shows the strongest color among its pages that have a count.
- **Sign-in through another service** (Rust): `Panel::sign_in(provider)` with the `SignInProvider` trait checks the password and the code. Attempt limits, the new session ID, `access`, and `login_guard` still apply. "Remember me" is hidden and ignored. The app does not start when a panel of the same user type uses `Profile::two_factor(..)`.
- **`Panel::login_ip_limit(n)`** (Rust): sign-in attempts per address in 15 minutes. Default: 20, as before.
- **`Panel::content_sources(..)`** (Rust): adds sources to `connect-src`, `media-src`, `img-src`, `worker-src`, and `frame-src` of the panel's Content Security Policy. Scripts, styles, and framing cannot be loosened.
- **The renderer as a package** (Rust): `@tinoleaf/renderer` installs from this repository, and `mount({ blocks, topbarEnd, overlays, search, onSignedIn, onSignedOut })` starts the panel in a bundle you build with its Vite preset. `search` lets the app answer the top bar search box on every page. `examples/shop/panel` is a working bundle.
- **Go and PHP:** types for the new `schema/v1` nodes and fields. The builders above exist only in the Rust version.

### Changed

- **Rust: requires `laravel-rust` `0.5`** (`>=0.5.0, <0.6`). Update the framework in the same step as Tinoleaf and read its upgrade guide for your own code. Of its ten breaking changes since `0.3`, one affected this repository:

  | Version | Breaking change | In Tinoleaf |
  | --- | --- | --- |
  | `0.4` | Validation rules take an array of choices | **Applied:** `one_of([..])` in Shop and the tests |
  | `0.4` | Models have a `load_where` method | Does not apply: no field or method of that name |
  | `0.4` | `Ulid` is a lowercase type of its own | Does not apply: not used |
  | `0.4` | `TypesenseEngine` has `embedding_api_key` | Does not apply: not used |
  | `0.4` | Scoped route bindings require a relationship | Does not apply: panel routes do not bind models |
  | `0.4` | `RequestGuard::user` takes `&mut Request` | Does not apply: no custom guard |
  | `0.4` | `S3Disk` has new fields | Does not apply: never built by hand |
  | `0.5` | Dispatching a job returns an `Option` | Does not apply: no job is dispatched |
  | `0.5` | `retry_on_lost_connection` was removed | Does not apply: never called |
  | `0.5` | `config::app::App` has locale fields | Does not apply: never built by hand |

- **Rust: users who chose "Remember me" sign in once more** after the update, because `laravel-rust` `0.4` rejects the older cookies.
- **Rust: the per-address limit of the two-factor code step** is now the same as for passwords (20 in 15 minutes, separate counter) instead of 5 in 5 minutes, so colleagues behind one address no longer block each other. The limit of 5 codes in 5 minutes per account stays.
- **Menu counts above 99** are shown as `99+` in every version.
- **Rust types:** `schema::Entry.label` is now an `Option`. `PageMeta`, `ClusterNav`, `InfolistRecord`, and `Boot` have new fields. This matters only to code that builds these types by hand.

## [go/v0.4.0] - 2026-12-23

The Laravel Go version (`schema/v1` `1.21`, same HTTP contract, byte-identical `go/dist`).

### Added

- Types for the new `schema/v1` nodes and fields: app components, tabs, count colors, and home pages. The builders for them exist only in the Rust version.

## [0.3.3] - 2026-12-22

Business numbers above lists, a quick-view drawer, and safer forms (`schema/v1` `1.20`, additive).

### Added

- **Business numbers above a list** (`Resource::list_kpis` in Rust, `Resource.ListKPIs` in Go, `Resource::listKpis` in PHP; off by default): one to six figures (number, money, percent) computed over the viewer's scoped query, not the current page. `load_batch` / `LoadBatch` / `loadBatch` answers all of them with one SQL query. A figure can open a filter tab of the table. Up to two `ChartWidget`s sit in a collapsed section that sends no request until opened. One failing figure shows an error in its own tile and is reported once on the server.
- **Quick view** (`Table::quick_view()` in Rust, `Table.QuickView()` in Go, `Table::quickView()` in PHP; off by default): a row button or `Space` opens the record's infolist in a drawer over the list, with previous / next, the record's header actions, and `?preview=<key>` in the address. The browser Back button closes it. `can_view` decides per row, and columns that are not in the infolist are never sent. Startup fails when the resource has no infolist.
- **Forms:**
  - Warning before unsaved input is lost: links, Back / Forward, closing the tab, sign-out, switching the working context, and uploads in progress. On by default; opt out with `Form::unsaved_warning(false)` (Go `UnsavedWarning`, PHP `unsavedWarning`).
  - When the session ends while a form has unsaved input, the page stays. After signing in again in another tab, saving works; if a different user or working context took over, saving is locked.
  - On long create and edit pages the save bar follows the screen while there is unsaved input. Opt out with `Form::floating_save_bar(false)` (Go `FloatingSaveBar`, PHP `floatingSaveBar`).
  - **Save and add another** (`Resource::CREATE_ANOTHER`, Go `CreateAnother`, PHP `$createAnother`; off by default). `.keep_on_create_another()` keeps a field's value for the next record; startup rejects it on file uploads and sensitive fields.
  - `Radio` as choice buttons: `buttons()` / `Buttons()`, up to six options with an optional icon and colour.
  - Character counters on `TextInput` and `Textarea` with a `max_length`, and the accepted file types, size, and count under `FileUpload`. Both can be turned off per field.

### Changed

- **Rust and Go: `Radio` rejects values outside its options** with `422`, as PHP already did. Check code that posts other values to a `Radio` field.
- **Renderer:** tino-ui `2.23.0`. The first load is split: charts, dialogs, drawers, and rarely used fields are separate files loaded on demand. A change of appearance or light / dark mode applies at once in other open tabs.

### Project

- **Browser demo of 12 industries** at [tinoleaf.tino.page/demo](https://tinoleaf.tino.page/demo) (`demo/`, not part of the packages): the real renderer on sample data, no server and no sign-in, with a switch for industry and colours.

## [go/v0.3.3] - 2026-12-22

The Laravel Go version, same scope as `0.3.3` (`schema/v1` `1.20`, same HTTP contract, byte-identical `go/dist`).

### Added

- Same as `0.3.3`: `Resource.ListKPIs`, `Table.QuickView`, `Resource.CreateAnother` with `KeepOnCreateAnother`, `Radio.Buttons`, `Form.UnsavedWarning`, `Form.FloatingSaveBar`, `CharacterCount`, and `ConstraintsHint`.

### Changed

- `Radio` rejects values outside its options with `422`.

## [0.3.2] - 2026-12-22

Conflict warnings, Vietnamese business data, and richer charts (`schema/v1` `1.19`, additive). Every feature is opt-in: panels that do not call the new methods keep the exact `0.3.1` JSON.

### Added

- **Warning when two people edit the same record** (`Resource::CONFLICT_CHECK` in Rust, `Resource.ConflictCheck` in Go, `Resource::$conflictCheck` in PHP; off by default): edit forms, `has_many` relation dialogs, inline cells, and single-record actions send the version they loaded. When the record changed in between, the server answers `409 RecordConflictError` and the form opens a comparison (field, your value, current server value) with three choices: back to the form, load the latest, or keep your changes, which re-sends only the fields you edited.
  - The version is an `HMAC-SHA256` over every model column and many-to-many key, so it needs no extra column and also detects two writes in the same second on MySQL `DATETIME(0)`. The check runs on the row locked with `SELECT ... FOR UPDATE`, in the same transaction as the write.
  - `404` and `403` always come before `422` and `409`. The `409` body leaves out fields hidden by `visible_when`, credential fields, and related records outside the viewer's `query(user)`. API clients that send no version keep working.
  - The form field name `_expected_version` is reserved and stops startup.
- **Vietnamese business data:**
  - Money in words on `MoneyColumn`, `MoneyEntry`, and `MoneyInput`: `in_words` / `InWords` / `inWords`.
  - Server-side checks and normalization on `TextInput`: tax codes (10-digit check digit, 13-character branches, optional 12-digit personal codes), 12-digit citizen IDs, and phone numbers with optional landlines and `+84` storage: `vn_tax_code`, `vn_enterprise_tax_code`, `vn_id_card`, `vn_phone`, `vn_phone_with_landline`, `vn_phone_e164` (Go `VNTaxCode`…, PHP `vnTaxCode`…).
  - Masked `TextColumn`: `mask_vn_id`, `mask_vn_phone`, `mask(start, end)` (Go `MaskVNID`…, PHP `maskVnId`…). The server masks lists, relation tables, table widgets, custom page tables, global search, and CSV exports, and drops row links that contain the original value. `CsvExport::can_export_unmasked(..)` lets chosen users export original values; everyone else gets `403`. Boot checks reject masked columns that are copyable or editable, and searchable, sortable, or filterable citizen ID columns.
  - Lunar dates computed at `UTC+7` for 1900–2100 on `DateColumn`, `DateEntry`, `DatePicker`, and `DateTimePicker`: `lunar` / `Lunar`.
- **Charts:** ring charts (`ChartWidget` `donut`), a chart / table switch (`table_view` / `TableView` / `tableView`), CSV download (`csv_download` / `CSVDownload` / `csvDownload`), and trend lines on stat cards (`StatValue` `sparkline` / `Sparkline`).

### Changed

- **Renderer:** tino-ui `2.22.1`. The lunar calendar is its own 2.5 KB chunk, loaded only on pages that show lunar dates.

### Fixed

- **Mobile top bar:** at 390 px the staff badge no longer overlaps the panel switcher.
- **Dashboard charts:** a chart beside a taller widget fills the height of its card, and chart tables show column labels on phones.

## [go/v0.3.2] - 2026-12-22

The Laravel Go version, same scope as `0.3.2` (`schema/v1` `1.19`, same HTTP contract, byte-identical `go/dist`).

### Added

- Same as `0.3.2`: `Resource.ConflictCheck`, `InWords`, `VNTaxCode` / `VNIDCard` / `VNPhone`, `MaskVNID` / `MaskVNPhone` / `Mask`, `CSVExport.CanExportUnmasked`, `Lunar`, `ChartWidget.Donut` / `TableView` / `CSVDownload`, and `StatValue.Sparkline`.

## [0.3.1] - 2026-12-22

Panel appearance: colour palettes, fonts, corner styles, and an optional Appearance drawer (`schema/v1` `1.18`, additive). Panels that do not call `appearance` keep the exact `0.3.0` look and JSON.

### Added

- Panel appearance presets, UI fonts, corner styles, dark-surface palette tinting, and user customization drawer (schema v1.18):
  - `Panel::appearance(Appearance::make().palette(..).font(..).corners(..).user_choice())` in Rust, `Panel.Appearance(tinoleaf.NewAppearance().Palette(..).Font(..).Corners(..).UserChoice())` in Go, and `Panel::appearance(Appearance::make()->palette(..)->font(..)->corners(..)->userChoice())` in PHP emit `PanelInfo.appearance` alongside `brand` in both `Boot` and `Page` (omitted completely when unset so existing `Boot` JSON is unchanged). Boot checks reject combining `appearance.palette` with `brand_color` or `chrome_color`.
  - Eight non-red WCAG 2.1 AA colour palettes (`leaf`, `ocean`, `indigo`, `violet`, `lotus`, `amber`, `teal`, `slate`) routed through the existing `applyBrandColor`, `applyChromeColor`, and `applyHeroColor` CSSOM generators without altering semantic status tokens (`ok`, `warn`, `bad`, `info`). In dark mode, the seven non-`leaf` palettes also subtly tint dark content surfaces (`canvas`, `panel`, `panel-2`, `panel-3`, borders, and shadows) to match the palette hue while keeping light mode, `leaf`, and `brand_color`/`chrome_color`-only panels unchanged.
  - Self-hosted variable `.woff2` subsets (latin + latin-ext + Vietnamese + `₫`, `wght` 400–700, verified equal-width tabular digits) for `Nunito`, `IBM Plex Sans` (`wdth` axis stripped), and `Source Sans 3`, plus `Inter` (default) and `system`, loaded lazily via `<html data-font="…">` under CSP `font-src 'self'`, alongside `round` / `soft` (`data-corner="soft"`) corner styles and `light` / `dark` / `system` mode (deleting `tinoleaf.theme` and reacting live to OS colour-scheme changes).
  - When `user_choice` is enabled, an **Appearance** (`Giao diện`) item next to Profile opens a live-preview `Drawer` persisting only changed keys per panel in `localStorage` (`tinoleaf.appearance.<panel id>`), applied before first paint in `main.tsx` while keeping login, forgot-password, and reset-password screens on panel defaults. Enabled on Shop `/admin` across Rust, Go, and PHP (`/warehouse` unchanged).

## [go/v0.3.1] - 2026-12-22

The Laravel Go version, same scope as `0.3.1` (`schema/v1` `1.18`, same HTTP contract, byte-identical `go/dist`).

### Added

- Same as `0.3.1`: `Panel.Appearance(tinoleaf.NewAppearance().Palette(..).Font(..).Corners(..).UserChoice())`.

## [0.3.0] - 2026-12-22

### Added

- **Custom pages** (`schema/v1` `1.14`, `PageMeta.kind = "custom"`, `Page.blocks`, `_pages/{page}/_tables/{block}`, `_pages/{page}/_forms/{block}`, `_pages/{page}/_actions/{action}`): compose standalone operational or settings screens from widget groups, narrowed resource tables, custom forms (`fill`/`save` with optional read-only mode), and header actions, placed in sidebar groups or menu clusters with explicit `can_access` / `CanAccess` / `canAccess` policy gates:
  - Rust: `Panel::custom_page(CustomPage::make(slug, title))`, `PageTable::make`, `PageForm::make`, `PageFormContext<U>`.
  - Go: `Panel.CustomPage(NewCustomPage[U](slug, title))`, `NewPageTable[M, U]`, `NewPageForm[In, U]`, `PageFormContext[U]`.
  - PHP: `Panel::customPage(CustomPage::make(slug, title))` / `customPages(...)`, `PageTable::make`, `PageForm::make`, `PageFormContext`.
- **Dashboard period selector & previous-period comparison** (`schema/v1` `1.14`, `Page.period`, `DashboardPeriodSpec`, `Stat.previous_value`, `GET _widgets/{id}?period=&from=&to=&compare=`): panel-level time period presets (`today`, `7d`, `30d`, `quarter`, `year`), optional custom date ranges (`max_days` up to `731`), and previous-period comparison resolved in `panel.timezone`:
  - Rust: `Panel::dashboard_period(DashboardPeriod::standard() | DashboardPeriod::new())`, `WidgetContext::period()`, `StatValue::previous_value` / `compare_previous`, `TableWidget::query_with_context`.
  - Go: `Panel.DashboardPeriod(StandardDashboardPeriod() | NewDashboardPeriod())`, `PeriodFromContext(ctx)`, `StatValue.PreviousValue` / `ComparePrevious`, `TableWidget.QueryWithContext`.
  - PHP: `Panel::dashboardPeriod(DashboardPeriod::standard() | DashboardPeriod::make())`, `ResolvedPeriod`, `StatValue::previousValue` / `comparePrevious`, `TableWidget::queryWithContext`.
- **Sorting and accent-insensitive search on `belongs_to` columns** (`schema/v1` `1.14`): allow `.sortable()` / `.searchable()` (and `default_sort`) on `belongs_to` relationship text columns across SQLite, PostgreSQL 18, and MySQL 8.4 using target-scoped subqueries (`TargetResource::query(user)` and `deleted_at IS NULL`) with `NULL`s sorted last and deterministic primary-key tie-breaking; columns automatically downgrade to non-sortable/non-searchable when the viewer lacks `viewAny` on the target resource:
  - Rust: `TextColumn::relationship` / `TextColumn::belongs_to` with `.sortable()` / `.searchable()`.
  - Go: `TextColumn.Relationship` / `TextColumn.BelongsTo` (and `tinoleaf.BelongsTo`) with `.Sortable()` / `.Searchable()`.
  - PHP: `TextColumn::relationship` / `TextColumn::belongsTo` with `->sortable()` / `->searchable()`.
- **Date-range filters and sentence-style advanced filters** (`schema/v1` `1.15`, `DateRangeFilter`, `Table.advanced_filters`, `FilterQuery`, `filter[<name>]=<from>..<to>`, `?rules=`): calendar date-range filters with optional quick presets (`presets`) and timezone-aware half-open boundaries, plus composable `all` / `any` rule builders (up to 10 rules, 2048-byte JSON cap, parenthesized inside `query(user)` and soft-delete scopes) for `_rows`, `_export`, relation tables, and custom page tables:
  - Rust: `DateRangeFilter::make(col)`, `Table::advanced_filters()`, `Table::advanced_filter_field(FilterField::text|belongs_to|number|money|date|select|boolean)` / `advanced_filter_fields`.
  - Go: `NewDateRangeFilter(&m.Col)`, `Table.AdvancedFilters()`, `Table.AdvancedFilterField(NewTextFilterField|NewBelongsToFilterField|NewNumberFilterField|NewMoneyFilterField|NewDateFilterField|NewSelectFilterField|NewBooleanFilterField)` / `AdvancedFilterFields`.
  - PHP: `DateRangeFilter::make('col')`, `Table::advancedFilters()`, `Table::advancedFilterField(AdvancedFilterField::text|belongsTo|number|money|date|select|boolean)` / `advancedFilterFields`.
- **Customizable tables and per-user preferences** (`schema/v1` `1.15`, `Table.customizable`, `TablePreferencePayload`, `GET|PUT|DELETE _table-preferences/{table_key}`): column reordering (drag-and-drop and keyboard), visibility toggles with pinned `locked_columns` and `default_hidden_columns`, row density (`default` / `compact`), browser storage by default, and optional database persistence isolated by `(panel_id, user_id, table_key)`:
  - Rust: `Table::customizable()`, `customizable_compact()`, `default_hidden(...)`, `locked_columns(...)`, `Panel::table_preferences()`, `tinoleaf::table_preferences::{create_table, drop_table}`.
  - Go: `Table.Customizable()`, `CustomizableCompact()`, `DefaultHidden(...)`, `LockedColumns(...)`, `Panel.TablePreferences()`, `tinoleaf.CreateTablePreferencesTable` / `DropTablePreferencesTable`.
  - PHP: `Table::customizable()`, `customizableCompact()`, `defaultHidden(...)`, `lockedColumns(...)`, `Panel::tablePreferences()`, `TinoleafMigrations::createTablePreferencesTable()`.
- **Inline cell editing** (`schema/v1` `1.15`, `*.editable`, `RowCan.editable_columns`, `PATCH _records/{resource}/{key}/_cell`): quick popover editing on `TextColumn`, `NumberColumn`, `MoneyColumn`, and `BadgeColumn` reusing the resource form's validation, authorization (`can_update`), `disabled_when` / `visible_when`, and row scoping (disabled on trashed rows):
  - Rust: `TextColumn::editable()`, `NumberColumn::editable()`, `MoneyColumn::editable()`, `BadgeColumn::editable()` / `editable_options(...)`.
  - Go: `TextColumn.Editable()`, `NumberColumn.Editable()`, `MoneyColumn.Editable()`, `BadgeColumn.Editable()` / `EditableOptions(...)`.
  - PHP: `TextColumn::editable()`, `NumberColumn::editable()`, `MoneyColumn::editable()`, `BadgeColumn::editable()` / `editableOptions(...)`.
- **Shortcuts bar: preset tabs with async badge counts and saved views** (`schema/v1` `1.16`, `Table.tabs`, `Table.default_tab`, `Table.saved_views`, `GET _tab-counts/{resource}`, `GET|POST _views/{resource}`, `PATCH|DELETE _views/{resource}/{id}`): up to 12 developer-defined filter tabs with `?tab=<slug>` narrowing and async counts, plus personal and policy-gated team-shared saved views storing only filter/sort/column parameters and always executing through the viewer's `query(user)`:
  - Rust: `Table::tab(TableTab::all|make)` / `tabs(...)` / `default_tab(...)`, `Table::saved_views()`, `Panel::saved_views(SavedViews::make().can_share(...))`, `tinoleaf::saved_views::{create_table, drop_table}`.
  - Go: `Table.Tab(NewAllTableTab|NewTableTab)` / `Tabs(...)` / `DefaultTab(...)`, `Table.SavedViews()`, `Panel.SavedViews(NewSavedViews().CanShare(...))`, `tinoleaf.CreateSavedViewsTable` / `DropSavedViewsTable`.
  - PHP: `Table::tab(TableTab::all|make)` / `tabs(...)` / `defaultTab(...)`, `Table::savedViews()`, `Panel::savedViews(SavedViews::make()->canShare(...))`, `TinoleafMigrations::createSavedViewsTable()`.
- **Forgot and reset password** (`schema/v1` `1.16`, `Boot.password_reset`, `POST _forgot-password`, `POST _reset-password`, `{path}/forgot-password`, `{path}/reset-password`): enumeration-safe email reset flow with one-time 32-byte tokens stored only as HMAC-SHA256 digests in cache, links built from `APP_URL` / `base_url` (never `Host`), re-verification of `access` and `login_guard` on reset, session invalidation, and no automatic sign-in:
  - Rust: `Panel::password_reset(PasswordReset::make().ttl_minutes(...).min_password_length(...).base_url(...).send_using(...))`.
  - Go: `Panel.PasswordReset(NewPasswordReset[U]().TTLMinutes(...).MinPasswordLength(...).BaseURL(...).SendUsing(...))`.
  - PHP: `Panel::passwordReset(PasswordReset::make()->ttlMinutes(...)->minPasswordLength(...)->baseUrl(...)->sendUsing(...))` (`Tinoleaf\Auth\PasswordResetMail`).
- **Column summaries and instant selection summary bar** (`schema/v1` `1.17`, `NumberColumn.summaries`, `MoneyColumn.summaries`, `Rows.summaries`): server-computed `sum`, `avg`, `min`, `max` in a single derived subquery over the viewer's scoped filtered query (omitted when `total == 0`, rejected at boot on keys, relations, sensitive/hidden columns, and `TableWidget`), paired with a table footer bar that switches immediately on the client (zero network requests) to tally ticked rows and lets users toggle full-table vs. selected totals without clearing selection:
  - Rust: `MoneyColumn::{sum, avg, min, max, summarize(SummaryKind)}`, `NumberColumn::{sum, avg, min, max, summarize(SummaryKind)}`.
  - Go: `MoneyColumn.{Sum, Avg, Min, Max, Summarize(schema.SummaryKind)}`, `NumberColumn.{Sum, Avg, Min, Max, Summarize(schema.SummaryKind)}`.
  - PHP: `MoneyColumn::{sum, avg, min, max, summarize(SummaryKind)}`, `NumberColumn::{sum, avg, min, max, summarize(SummaryKind)}`.

### Changed

- **Renderer:** updated tino-ui to `2.21.0` (from `2.20.0`) and raised the embedded renderer gzip bundle budget to `275 KB` for `0.3.0` features.
- **Renderer layout:** `StatsGrid` stretches rows cleanly when fewer than four stat cards are present; list toolbars, date filter labels, filter popovers, shortcuts row wrapping, and mobile period pickers wrap cleanly without overflow.
- **Rust public API (`TextColumn::relationship`):** `TextColumn::relationship<R: Model, V: 'static>(title)` now requires `V: 'static` on the related title column type so relationship sorting and search can inspect column types safely (satisfied by all concrete model column types). No other public API signatures changed across Rust, Go, or PHP.

### Upgrade notes

- **All new `0.3.0` features are off by default:** upgrading an existing `0.2.13` panel requires no code or database changes unless you opt into the new capabilities below.
- **Database migrations (only when enabling DB-persisted table preferences or saved views):**
  - **Table preferences** (needed only if you call `Panel::table_preferences()` / `Panel.TablePreferences()` / `Panel::tablePreferences()`):
    - Rust: call `tinoleaf::table_preferences::create_table(tx).await` in a new migration (creates `tinoleaf_table_preferences`).
    - Go: register `tinoleaf.CreateTablePreferencesTable` in `database/migrations/migrations.go`.
    - PHP: run `php artisan migrate` (auto-registered from `php/database/migrations/0001_01_01_000003_create_tinoleaf_table_preferences_table.php`; helper `TinoleafMigrations::createTablePreferencesTable()`).
  - **Saved views** (needed only if you call `Panel::saved_views(..)` / `Panel.SavedViews(..)` / `Panel::savedViews(..)`):
    - Rust: call `tinoleaf::saved_views::create_table(tx).await` in a new migration (creates `tinoleaf_saved_views`).
    - Go: register `tinoleaf.CreateSavedViewsTable` in `database/migrations/migrations.go`.
    - PHP: run `php artisan migrate` (auto-registered from `php/database/migrations/0001_01_01_000004_create_tinoleaf_saved_views_table.php`; helper `TinoleafMigrations::createSavedViewsTable()`).
- **Password reset requirements (only when enabling `password_reset` / `PasswordReset` / `passwordReset`):**
  - Requires `APP_KEY` of at least 32 characters (shorter keys fail at boot; an empty key still allows `key:generate` to run and answers `500` on reset endpoints until set) and a valid absolute `http(s)` `APP_URL` (or explicit `base_url` / `BaseURL` / `baseUrl`; the request `Host` header is never used).
  - **PHP session invalidation:** resetting a password always rotates the user's remember token and logs out the requesting browser session, and deletes other devices' sessions when `SESSION_DRIVER=database`.
- **No breaking changes** for `0.2.13` panels across PHP, Go, or Rust (other than the `V: 'static` bound on `TextColumn::relationship` in Rust, which concrete model column types already satisfy).

## [go/v0.3.0] - 2026-12-22

The Laravel Go version, same scope as `0.3.0` (`schema/v1` `1.17`, same HTTP contract, byte-identical `go/dist`).

### Added

- Same as `0.3.0`: `Panel.CustomPage` (`NewCustomPage`, `NewPageTable`, `NewPageForm`), `Panel.DashboardPeriod` (`StandardDashboardPeriod`, `NewDashboardPeriod`), sortable and searchable `belongs_to` columns (`TextColumn.BelongsTo`), `NewDateRangeFilter` and `Table.AdvancedFilters` (`New*FilterField`), `Table.Customizable` and `Panel.TablePreferences` (`CreateTablePreferencesTable`), inline cell editing (`.Editable()`), shortcuts tabs (`Table.Tab` / `NewTableTab`) and saved views (`Panel.SavedViews`, `CreateSavedViewsTable`), `Panel.PasswordReset` (`NewPasswordReset`), and column summaries (`MoneyColumn` / `NumberColumn` `.Sum()`, `.Avg()`, `.Min()`, `.Max()`, `.Summarize()`).

## [0.2.13] - 2026-12-22

### Added

- Laravel PHP edition (`tinovn/tinoleaf` Composer package, `composer.json` at the repository root, source under `php/src/`, namespace `Tinoleaf\`, Laravel `^13.0`, PHP `^8.4` with `ext-fileinfo`, `ext-intl`, `ext-mbstring`, and `ext-pdo`, auto-discovered `Tinoleaf\TinoleafServiceProvider`), reaching full feature parity with Rust and Go `0.2.12` (`schema/v1` `1.13` and `schema/v1/http-contract.md`; no code change to the Rust crates):
  - Shared prebuilt React renderer bundle in `php/dist/` (byte-identical to `crates/tinoleaf-react/dist` and `go/dist`, updated by `scripts/build-embed.mjs` and checked by `scripts/check-dist.mjs`), served directly by the package at `/vendor/tinoleaf/{file}?id=<hash>` without `vendor:publish`.
  - Complete Laravel PHP builder and runtime stack: `PanelProvider` / `Panel`, `Resource` with Eloquent `query(Authenticatable $user)` scoping and deny-by-default Laravel Policies (`viewAny`, `view`, `create`, `update`, `delete`, `restore`, `forceDelete`), tables, forms, infolists, custom/bulk/header/link actions, relation managers, soft deletes and trash, CSV export/import, global search, file and image uploads, multiple panels, database notifications, profile with TOTP two-step sign-in and sessions, application hooks (`Tinoleaf::useTotpCipher`, `Tinoleaf::verifyTotp`, `RequestContext`), `Repeater`, drag-and-drop reordering, `visibleWhen` / `disabledWhen`, `fillForm`, dependent server-side options (`optionsUsing` / `dependsOn`), `chromeColor`, menu clusters, `compactTopbar`, `loginHero`, `contextPicker`, and Vietnamese accent-insensitive search across SQLite (`SqliteFold`), PostgreSQL (`translate`), and MySQL / MariaDB (`replace`).
  - Artisan commands (`tinoleaf:install`, `make:tinoleaf-resource`, `make:tinoleaf-user`, `tinoleaf:check`, `tinoleaf:reset-2fa`, `tinoleaf:prune-uploads`), generating deny-by-default policies and skipping sensitive model fields.
  - Two-panel Laravel 13 Shop example (`php/examples/shop`, `/admin` and `/warehouse`), passing the renderer's Playwright end-to-end suite unchanged (`E2E_SHOP=php bash scripts/e2e.sh`). No public PHP demo is hosted on `tinoleaf.tino.page`.
  - CI workflow `.github/workflows/ci-php.yml`: `php` job (`composer validate`, Pint, PHPStan/Larastan, PHPUnit with `schema/v1` JSON Schema checks, `php/examples/shop` feature tests, and byte-level `diff -r php/dist crates/tinoleaf-react/dist`) and `php-db` job (PHPUnit on PostgreSQL 18 and MySQL 8.4).
  - Laravel PHP documentation in English and Vietnamese on the documentation site (`site/content/docs/php/{en,vi}/**`, wired to `php/examples/shop` snippets).

### Fixed

- PHP: resources without a form answer `403` on create and update, as in Go (was `404`).
- PHP: sign-in and TOTP counters use the store Laravel's `RateLimiter` really uses (`cache.limiter`, else `cache.default`, failover children included); a `null` store stops the boot, an `array` store only warns. TOTP step-up refuses to count in a database cache store whose connection is inside a transaction.
- PHP: the panel middleware also covers each panel's `context_picker` endpoint (CSRF refusal as `403` JSON, security headers).
- PHP: custom actions check permission (`403`) before reading the body (`400`/`422`).
- PHP: JSON arrays are refused where an object is required, with the same status codes as Go; malformed JSON on validated endpoints answers `400`.
- PHP: integers outside ±(2^53−1) and over-long string lists are refused with a field error; values already stored out of range no longer make reads and CSV export fail with `500`.
- PHP: `DateTimePicker` keeps the same instant whatever offset the browser sends and whatever `app.timezone` is.
- PHP: field builder constraints (required, length, min/max, choices, item counts, date formats) merge with `Resource::rules()` instead of being dropped.
- PHP: `BelongsToMany` lists, attach options, attach and detach use pivot subqueries instead of loading every related key.
- PHP: `Cache-Control` is exactly `no-store` on panel responses; global search resolves each title column once; the Shop staff lock follows `session.driver` and `session.table`.

## [go/v0.2.13] - 2026-12-22

The Laravel Go version, same scope as `0.2.12` (no code change); released with the PHP edition.

## [0.2.12] - 2026-12-19

### Added

- Compact top bar, custom sign-in hero, and working-context picker (schema v1.13):
  - `Panel::compact_topbar()` in Rust and `Panel.CompactTopbar()` in Go emit `panel.compact_topbar: true` in `Boot` and `Page`, moving the segmented language control, standalone light/dark toggle, and `environment_label` chip off the top bar and into `AccountMenu` across all viewport widths while keeping `environment_label` in the `< 768 px` sidebar drawer.
  - `Panel::login_hero(LoginHero::new(image_url).label(..).title(..).text(..))` in Rust and `Panel.LoginHero(tinoleaf.NewLoginHero(imageURL).Label(..).Title(..).Text(..))` in Go emit `panel.brand.login_hero` in `Boot` and `Page`, replacing the 3D leaf scene and hero logo with a full-bleed same-origin `<img alt="" aria-hidden="true">` while preserving the header/sidebar logo and falling back individually to default hero copy when `label`, `title`, or `text` is omitted (if the image fails to load, the hero frame stays empty without breaking layout). Boot checks reject combining `login_hero` with `login_scene`, unsafe URLs, and empty or oversized copy fields.
  - `Panel::context_picker(ContextPicker::new(label, endpoint))` in Rust and `Panel.ContextPicker(tinoleaf.NewContextPicker(label, endpoint))` in Go emit `panel.context_picker` in `Boot` and `Page` (plus `ContextChoices` and `ContextOption` schema types) to wire `TopbarPicker` in `Topbar.left` (after the staff badge and panel switcher) to an application-owned `GET`/`PUT {endpoint}` endpoint. The renderer fetches `GET {endpoint}` once on frame open, shows the picker when at least two choices exist, logs a single `console.warn` and hides the picker on invalid or failed responses, sends XSRF-protected `PUT {endpoint}` (`{ "value": string | null }`) on selection change, refreshes queries on `204` (redirecting to the panel home page if the open page returns `403` or `404`), and shows an error toast while keeping the current selection on `422` or other errors.
  - Both Rust (`examples/shop`) and Go (`go/examples/shop`) Shop `/admin` panels enable `compact_topbar`, a neutral `prefers-reduced-motion`-safe animated `/login-hero.svg`, and the `/shop/working-store` context picker.

### Changed

- Renderer: tino-ui 2.20.0 (from 2.19.2), adding a divider before standalone untitled sidebar groups that follow a titled group, `Topbar.compact`, and `Topbar.env` inside `AccountMenu`.

## [go/v0.2.12] - 2026-12-19

The Laravel Go version, same scope as `0.2.12` (`schema/v1` `1.13`, same HTTP contract, byte-identical `go/dist`).

### Added

- Same as `0.2.12`: `Panel.CompactTopbar()`, `Panel.LoginHero(NewLoginHero(..))` and `Panel.ContextPicker(NewContextPicker(..))`, with the same boot checks; tino-ui 2.20.0.

## [go/v0.2.11] - 2026-12-18

The Laravel Go version, same scope as `0.2.11` (`schema/v1` `1.12`, same HTTP contract, byte-identical `go/dist`).

### Fixed

- Same as `0.2.11`: a long page title stays on two lines beside the header actions (tino-ui 2.19.2).

## [0.2.11] - 2026-12-18

### Fixed

- Renderer: tino-ui 2.19.2 (from 2.19.1). On wide screens the header actions still fit beside the 20rem title column, so a long title (110 characters at 1920 px, reported from 263) wrapped into four lines beside them. The title column now also keeps the width the title needs for two lines; a longer title sends the actions to their own row below it. Short titles look as before.

## [go/v0.2.10] - 2026-12-18

The Laravel Go version, same scope as `0.2.10` (`schema/v1` `1.12`, same HTTP contract, byte-identical `go/dist`).

### Fixed

- Same as `0.2.10`: a page header with many actions no longer squeezes the title (tino-ui 2.19.1).

## [0.2.10] - 2026-12-18

### Fixed

- Renderer: tino-ui 2.19.1 (from 2.19.0). On view, edit and list pages, a header with many actions (for example six) squeezed the title into a one-word-wide column and the first button could sit over it. The title column now keeps at least 20rem (24rem with the icon tile); when the actions no longer fit beside it they move to their own row below the title and wrap there. Headers with few actions look as before.

## [go/v0.2.9] - 2026-12-17

The Laravel Go version, same scope as `0.2.9` (`schema/v1` `1.12`, same HTTP contract, byte-identical `go/dist`).

### Changed

- Same as `0.2.9`: tino-ui 2.19.0 in the renderer, built with vite 8.3.7.

## [0.2.9] - 2026-12-17

### Changed

- Renderer: tino-ui 2.19.0 (from 2.18.0). Its date and time pickers load their calendar on demand in apps; the renderer keeps the calendar in `tinoleaf.js` (`renderer/vite.config.ts` puts a static import in place of tino-ui's `datetime-panels-loader.ts`), because a lazy chunk would import the entry and mount the app twice. No visible change.

### Security

- Renderer build: vite 8.3.7 (from 8.3.5) for GHSA-p4f5-76q4-ffq7, which affects the Vite dev server only; the embedded bundle is not affected.

## [go/v0.2.8] - 2026-12-17

The Laravel Go version, same scope as `0.2.8` (`schema/v1` `1.12`, same HTTP contract, byte-identical `go/dist`).

### Added

- Same as `0.2.8`: `Package.TOTPCipher(TOTPSecretCipher)`, `VerifyTOTP(ctx, user, code)` and `RequestContextFrom(ctx)`.

### Changed

- `Panel.UserRoles` runs on every signed-in panel request (it fills `RequestContext.UserRoles`), not only for `GET _me`.

## [0.2.8] - 2026-12-17

### Added

- TOTP secret cipher: `TinoleafServiceProvider::totp_cipher(impl two_factor::TotpSecretCipher)` in Rust and `Package.TOTPCipher(tinoleaf.TOTPSecretCipher)` in Go encrypt the two-step sign-in secret with the app's own key or key service instead of `APP_KEY`, for every panel of the app: `encrypt` / `Encrypt` when a user sets it up (before anything is stored) and `decrypt` / `Decrypt` at each code check, both given the user's auth id. An error fails the request with `500` (nothing stored, no code accepted, the time step left unused) and never falls back to `APP_KEY` or the plain secret; a cipher that hands back the secret itself, or a decrypted secret under 128 bits, is refused. Without a cipher nothing changes and no data migration is needed.
- Step-up verification: `two_factor::verify_totp(&user, code) -> laravel::Result<TotpVerification>` (`Verified`, `Invalid`, `Locked`, `NotEnrolled`) in Rust and `tinoleaf.VerifyTOTP(ctx, user, code) (TOTPResult, error)` (`TOTPVerified`, `TOTPInvalid` as the zero value, `TOTPLocked`, `TOTPNotEnrolled`) in Go check a fresh 6-digit code of the signed-in user (another account is an error) while a panel handles a request, for app code guarding a sensitive action. They share the sign-in's state: a time step used at step-up is refused at `_login/2fa` and the other way round, and codes tried at either count against the same per-account and per-IP limits of that panel (5 in 5 minutes). A time step used by a handler whose transaction rolls back is marked used again when the request ends. Recovery codes are not accepted; outside a panel request, inside a database transaction with the `database` cache store (whose count would roll back), or when the secret cannot be decrypted, they return an error, never a pass.
- Request context: `RequestContext::current()` in Rust and `tinoleaf.RequestContextFrom(ctx)` in Go give custom action handlers, `create`/`update`/`delete` (`Create`/`Update`/`Delete`) hooks, `before_reorder` and the code they call the panel id, the signed-in user's id and `user_roles`, the client IP as the framework reports it behind trusted proxies, the client's source port (the connection's own port, or behind a trusted proxy the port written in the client's `X-Forwarded-For` entry; never `X-Forwarded-Port`) and the request id (client-settable, for correlating logs), for audit logs and the app's own authorization. Existing handler and hook signatures are unchanged.

### Changed

- `Panel::user_roles` runs on every signed-in panel request (it fills `RequestContext::user_roles`), not only for `GET _me`.

## [go/v0.2.7] - 2026-12-17

The Laravel Go version, same scope as `0.2.7` (`schema/v1` `1.12`, same HTTP contract, byte-identical `go/dist`).

### Added

- `Panel.Cluster(slug, label, icon)` and `Panel.ClusterSection(label)` menu clusters.

### Changed

- Same as `0.2.7`: collapsed "Bộ lọc" filters (tino-ui 2.18.0) and the aligned, larger sidebar brand logo.

### Fixed

- Same as `0.2.7`: a stretched `area_hero` chart fills the card height.

## [0.2.7] - 2026-12-17

### Added

- Menu clusters (schema v1.12): `Panel::cluster(slug, label, icon)` and `Panel::cluster_section(label)` in Rust (`Panel.Cluster(slug, label, icon)` and `Panel.ClusterSection(label)` in Go) group related resources behind a single untitled sidebar `NavGroup` item and emit secondary navigation (`Page.cluster: ClusterNav { slug, label, icon?, sections }`) on every `list`, `create`, `edit`, and `view` page of cluster resources while keeping resource URLs unchanged. Calling `.cluster(..)` / `.Cluster(..)` closes any open navigation group and puts subsequent resources into the cluster until the next `navigation_group` / `NavigationGroup` or `cluster` / `Cluster` (resources before the first section sit in an untitled `ClusterSection`). Sidebar `navigation` shows the cluster item only when at least one non-`HIDDEN_IN_NAVIGATION` resource passes `can_view_any`, summing visible resource badges (omitting `badge` when none and isolating badge errors) and filtering `Page.cluster` by the same visibility rule (dropping empty sections; pages of a hidden resource inside a cluster keep `Page.cluster` when visible siblings exist). `GET {path}/_schema?page=<cluster-slug>` passes the panel access gate and returns `page.kind = "cluster"` with `Page.cluster` (or `404` when no items are visible), while `GET {path}/<cluster-slug>` serves the `200` SPA HTML shell. Boot checks reject invalid `Slug` values, reserved slugs (`profile`, `login`, `logout`, or starting with `_`), duplicate cluster slugs or collisions with resource slugs, clusters with no resources, `cluster_section` / `ClusterSection` calls outside a cluster, and empty cluster or section labels. Shop examples (`examples/shop` and `go/examples/shop`) and Rust/Go documentation updated with the `cai-dat` ("Cài đặt") cluster containing `"Hàng hoá"` (`CategoryResource`) and `"Cửa hàng"` (`StaffResource`), keeping `TagResource` hidden under `"Hàng hoá"`.

### Changed

- Renderer: tino-ui 2.18.0 (from 2.17.1). A list or relation table with two or more `select` filters shows them behind one "Bộ lọc" button right of the search box, with a count of filters set away from their default; the button opens a compact panel with the selects stacked and labelled and "Xoá lọc" (a bottom sheet at 767 px and narrower). One `select` filter stays on the row; status chips, the "Đang lọc" row and default filters are unchanged.
- Renderer: the sidebar brand logo starts at the menu icons' column, and a panel `logo_url` image is drawn larger (36 px high).

### Fixed

- Renderer: `area_hero` chart widgets now resize `AreaChart` via `ResizeObserver` to fill stretched main/side dashboard rows while keeping the 104 px minimum when unstretched or stacked.

## [go/v0.2.6] - 2026-12-17

The Laravel Go version, same scope as `0.2.6` (`schema/v1` `1.11`, same HTTP contract, byte-identical `go/dist`).

### Added

- `Panel.LoginScene()`: keep the 3D leaf scene on the login hero when the panel has a logo.

### Changed

- Same as `0.2.6`: the `area_hero` chart follows `ChromeColor`, or `BrandColor` when there is no frame colour; demo accounts are quick sign-in cards under the login button; tino-ui 2.17.1 with a single top-bar search field.

### Fixed

- Same as `0.2.6`: a long `TextColumn` description no longer widens the table.

## [0.2.6] - 2026-12-17

### Added

- Sign-in 3D leaf scene with a custom logo (schema v1.11): `Panel::login_scene()` in Rust and `Panel.LoginScene()` in Go emit `Brand.login_scene: true` in `Boot` (HTML shell) and `Page.panel.brand` (omitted when unset), so the sign-in hero keeps `LeafScene` (tinted by `chrome_color` when set) and default hero copy even when `logo_url` is set while keeping the logo in the sign-in header.

### Changed

- Renderer: `area_hero` chart widgets now derive hero surface, glow, text, stroke, accent, tooltip, and dark-mode ring tokens from `brand.chrome_color` (falling back to `brand.color`) via CSSOM at WCAG AA contrast, leaving default tokens untouched when neither colour is set.
- Renderer: the demo accounts of a public demo now sit under the sign-in button as compact cards (3 per row, 2 at 390 px) under a "Quick sign-in (demo accounts)" heading; one click fills the form and signs in, the clicked card shows the busy state, an error keeps the account in the form, and the form starts empty.
- Renderer: tino-ui 2.17.1 (from 2.15.2). The top-bar search at 1241 px and wider opens in place over its hint pill, so there is one search field with the results dropping beneath it instead of a second input under the bar; also brings the 2.16.0 date and time picker components and the 2.17.0 icons.

### Fixed

- Renderer: `TextColumn::description` no longer widens auto-layout table columns; it fills the column width set by the main text, truncates with an ellipsis in tables and mobile cards, and shows the full text on hover via `title`.

## [go/v0.2.5] - 2026-12-17

The Laravel Go version, same scope as `0.2.5` (`schema/v1` `1.10`, same HTTP contract, byte-identical `go/dist`).

### Fixed

- Same as `0.2.5`: a `main` and a `side` dashboard widget sharing a row have equal height.

## [0.2.5] - 2026-12-17

### Fixed

- Renderer: paired `main` and `side` dashboard widgets on the same row now stretch to equal height across chart (including `area_hero`), table, stats, loading, empty, and error states, centering empty and error states vertically while keeping data charts, tables, and KPIs top-aligned.

## [go/v0.2.4] - 2026-12-17

The Laravel Go version, same scope as `0.2.4` (`schema/v1` `1.10`, same HTTP contract, byte-identical `go/dist`).

### Added

- `Panel.ChromeColor`, `Action.URL` / `.NewTab()` link actions, `HiddenOnEdit` on relation managers, and `Table.EmptyAction` / relation `EmptyAction` empty-state buttons.

## [0.2.4] - 2026-12-17

### Added

- Panel frame colour (schema v1.10): `Panel::chrome_color("#0f2a6e")` in Rust and `Panel.ChromeColor("#0f2a6e")` in Go (validated at boot as `#` plus six hex digits like `brand_color`), emitted as `Brand.chrome_color` in both `Boot` (HTML shell) and `Page.panel.brand`, independent of `brand_color`. The renderer derives all sidebar, top bar, and sign-in hero frame tokens via a CSP-safe CSSOM stylesheet at ≥ 4.5:1 contrast in light and dark modes, leaving default frame tokens untouched when unset.
- Link actions (schema v1.10): `Action::url(|record: &M| -> Option<String>)` and `.new_tab()` on `Action<M, U>` (`NoInput`) in Rust, and `NewAction[M, U](..).URL(func(*M) string)` and `.NewTab()` in Go, usable on table row actions and edit/view page header actions. Boot checks forbid combining `.url(..)` / `.URL(..)` with handlers, dialog fields, or confirmations, require `.url(..)` / `.URL(..)` when `.new_tab()` / `.NewTab()` is set, and accept link actions without a handler. On rows (`_rows`, relation managers, `TableWidget`), the server evaluates `can_run` first (skipping URL evaluation when `can_run` is false or the row is in the trash) and populates `Row._action_urls[name]` only when `_can.actions[name]` is `true` with a safe relative URL; on edit/view `Page.actions`, link actions are included with `url` only when permitted and valid. Unsafe URLs are dropped with at most one `warn` per action per request using the shared safe relative URL check, `POST {path}/_action/{resource}/{name}` returns `404` for link actions before body reading or resource permission checks, and the renderer draws plain `<a href>` links bypassing the SPA router (adding `target="_blank" rel="noopener noreferrer"` and screen-reader text when `new_tab` is set).
- View-only relation managers: `.hidden_on_edit()` on `RelationManager::has_many` / `belongs_to_many` in Rust and `.HiddenOnEdit()` in Go (combinable with `.allow_on_view()` / `.AllowOnView()`). Edit pages omit `hidden_on_edit` relations from `Page.relations` (dropping the key when empty) while view pages and `_relations/**` endpoints remain unchanged; boot checks reject `.hidden_on_edit()` / `.HiddenOnEdit()` when the parent resource declares no `infolist`.
- Empty-state link button (schema v1.10): `Table::empty_action(label, url)` and parent-aware relation `.empty_action(label, |parent: &M| -> Option<String>)` in Rust (`Table.EmptyAction(label, url)` and relation `.EmptyAction(label, func(*M) string)` in Go), emitting `EmptyState.action` (`EmptyStateAction { label, url }`). On relations, the server evaluates the closure with the loaded parent record on both edit and view pages, overriding any static `Table::empty_action` and omitting the button (with one `warn` on unsafe URLs) when empty or invalid. Boot checks require `.empty_state(..)` on the table, a 1–60 character label, and a safe relative static URL; the renderer draws a primary `<a href>` button only when the table is genuinely empty (no search query, no active filter value, not in trash mode).
- Shop examples and Rust/Go documentation updated with warehouse `chrome_color("#134e4a")`, product `"Xem danh mục"` header link action, order `"Xem khách hàng"` new-tab row link action, customer `"Đơn hàng của khách"` view-only writable relation, and product `"Nhãn"` empty-state link button.

## [go/v0.2.3] - 2026-12-16

The Laravel Go version, same scope as `0.2.3` (`schema/v1` `1.9`, same HTTP contract, byte-identical `go/dist`).

### Added

- `OptionsUsing`, `DependsOn` and `OptionsContext[U]` on `Select` and `MultiSelect` with `POST _options` and the check on save, and `URL` / `Download` on `TextColumn` and `TextEntry`.

### Fixed

- Same as `0.2.3`: a relationship `MultiSelect` in a custom action dialog no longer gets `404`.

## [0.2.3] - 2026-12-16

### Added

- Dependent server-side options (schema v1.9): `Select::options_using`, `MultiSelect::options_using`, `.depends_on(..)`, `OptionsContext<U>`, and `Choice::new` in Rust (`OptionsUsing`, `DependsOn`, and `OptionsContext[U]` in Go) for resource forms, both `Repeater` nesting levels, and custom action dialogs. Boot checks forbid `options_using` inside `RelationManager` forms, disallow combining it with static options or relationships, and require `depends_on` to name 1–10 distinct real fields in the same scope without self-references. `POST {path}/_options/{resource}/{field_path}` (accepting dotted paths through repeaters without indexes and an `OptionsRequest` body) enforces the same permission checks as `GET _options` before validating the payload or running callbacks, filters returned choices by `q` (case- and Vietnamese-accent-insensitive on labels) up to 200 items, and logs callback errors as plain `500` responses. On `_records` create/update (including both repeater levels) and custom `_action` dialogs, the server re-validates every visible, unlocked, non-empty `options_using` field against the normalized state (`422` at the field or dotted path on mismatch).
- Links on text columns and infolist entries (schema v1.9): `TextColumn::url` / `.download()` and `TextEntry::url` / `.download()` in Rust (`TextColumn.URL` / `.Download()` and `TextEntry.URL` / `.Download()` in Go), emitting `link: "page" | "download"` in `_schema` and validated relative URLs in `Row._urls` (`_rows`, relation managers, `TableWidget`) and `InfolistRecord._urls` (`_infolist`). Unsafe URLs (not starting with `/` or starting with `//`, containing `\`, whitespace, control characters, or exceeding 2048 characters) are dropped and logged at most once per column per request; CSV exports remain plain text; the renderer draws plain `<a href>` (with `download` when `link: "download"`) bypassing the SPA router on table cells, mobile cards, and infolist entries.
- Renderer: `Select` and `MultiSelect` with server options post `OptionsRequest` (whole form or dialog, the repeater item and its index), ask again when a `depends_on` field changes and clear the dependent value, and show loading, empty and error states; text cells and entries with `link` render a plain `<a href>` (with `download` when set) that bypasses the SPA router, after checking the same URL rule as the server.
- Shop examples and Rust/Go documentation updated with dependent option groups (`show_if_group` / `show_if_value`), order code links, and product original-image download entries.

### Fixed

- Relationship `MultiSelect` fields inside custom action dialogs (`MultiSelectRelationshipField` in `renderer`) now send the `action` parameter on `GET {path}/_options/{resource}/{field}` requests instead of returning `404`.

## [go/v0.2.2] - 2026-12-16

The Laravel Go version, same scope as `0.2.2` (`schema/v1` `1.8`, same HTTP contract, byte-identical `go/dist`).

### Added

- `NewRepeater` / `NewUntypedRepeater`, `VisibleWhen` with `WhenUntypedEq` / `WhenUntypedNeq` / `WhenUntypedIn` / `WhenUntypedNotIn` / `WhenUntypedFilled` / `WhenUntypedBlank`, `Table.Reorderable` and `Table.BeforeReorder` with the `_reorder` routes, and `ActionOutcome.FillForm`.

### Changed

- Same as `0.2.2`: `DisabledWhen` and `VisibleWhen` are allowed in relation manager forms and custom action dialogs.

## [0.2.2] - 2026-12-16

### Added

- Conditional field visibility (schema v1.8): `.visible_when(When<M>)` in Rust and `.VisibleWhen(Condition)` in Go across all field types, together with untyped condition helpers (`When::eq_untyped`, `When::neq_untyped`, `When::is_in_untyped`, `When::not_in_untyped`, `When::filled_untyped`, `When::blank_untyped` in Rust; `WhenUntypedEq`, `WhenUntypedNeq`, `WhenUntypedIn`, `WhenUntypedNotIn`, `WhenUntypedFilled`, `WhenUntypedBlank` in Go) for `Repeater` sub-fields and custom action dialogs. Boot checks enforce same-scope targets (including `item_key` as string and `lock_field` as bool inside a `Repeater`) and forbid self-targets and `visible_when` cycles. On save, the server merges state, evaluates `visible_when` in topological order (treating hidden fields as `null`), then evaluates `disabled_when`; submitted values for hidden or locked fields are ignored (updates preserve stored values, creates and action dialogs fall back to defaults or empty, and hidden repeater sub-fields are omitted).
- Structured `Repeater` form field (schema v1.8): `Repeater::make` / `Repeater::make_untyped` (`.field`, `.add_label`, `.item_key`, `.item_label`, `.lock_field`, `.reorderable(bool)`, `.collapsible(bool)`, `.cloneable(bool)`, `.min_items`, `.max_items`, `.columns`, `.default`) in Rust and `NewRepeater` / `NewUntypedRepeater` (`.Field`, `.AddLabel`, `.ItemKey`, `.ItemLabel`, `.LockField`, `.Reorderable(bool)`, `.Collapsible(bool)`, `.Cloneable(bool)`, `.MinItems`, `.MaxItems`, `.Columns`, `.Default`) in Go, accepting JSON value columns only (no plain `String` columns) on resource and `RelationManager` forms up to two nesting levels. Server normalization enforces strict per-field shapes, item count bounds (`max_items` defaulting to 200), server-owned `item_key` matching (stripping keys on create and unmatched keys on update; rejecting duplicate keys with `422`), server-owned `lock_field` flags (a `lock_field` requires an `item_key` at boot; ignoring client values and refusing deletion or reparenting of locked items or parents containing locked children with locale-aware `422` errors), conditional sub-fields, and dotted-path validation errors (such as `items.1.values.0.label`).
- Drag-and-drop row reordering (schema v1.8): `Table::reorderable` and `Table::before_reorder` in Rust (`Table.Reorderable` and `Table.BeforeReorder` in Go) backed by integer order columns (`i16`/`i32`/`i64`/`u16`/`u32`/`u64` in Rust; `int*`/`uint*` in Go), serving `POST {path}/_records/{resource}/_reorder` and `POST {path}/_relations/{resource}/{key}/{relation}/_reorder` (`404` on non-reorderable tables or `belongs_to_many` relations). When no `sort` parameter is present, `_rows` sorts by the order column ascending then primary key. Access and scope checks require `can_view_any` (and parent `can_update` on relations), 1–200 unique keys matching the exact live `query(user)` scope, and `can_update` on every record (`403` before `422`), then run `before_reorder` and write positions `1..=n` in a single transaction returning `204`.
- Unsaved edit form filling from single-record actions (schema v1.8): `ActionOutcome::fill_form` in Rust and `ActionOutcome.FillForm` in Go emitting `ActionResult.fill_form`. The server retains `fill_form` only on single-record resource actions (edit/view page header actions and row actions), strips any key not declared on the resource form, and removes `fill_form` completely on bulk and list header actions.
- Renderer: repeater item cards (two levels, collapse, clone, locked badge, add and remove within `min_items` / `max_items`), one drag handle for repeaters and tables that works with mouse, touch and keyboard (Space or Enter to pick up and drop, arrow keys, Home and End, Escape to cancel) with Vietnamese and English `aria-live` announcements and "Move up" / "Move down" buttons, `visible_when` evaluated in dependency order in forms, relation forms, action dialogs and repeater items, dotted `422` paths shown under the right sub-field (collapsed items with errors open), and `fill_form` applied on the edit page with a one-step Undo in the save bar.
- Shop examples and Rust/Go documentation updated across `Repeater`, `visible_when`, `reorderable` / `before_reorder`, `fill_form`, and `redirect`.

### Changed

- Opened `disabled_when` (alongside `visible_when`) to `RelationManager` forms and custom action dialogs in Rust and Go, lifting the `0.2.1` boot-time restrictions for those placements.

## [go/v0.2.1] - 2026-12-16

The Laravel Go version, same scope as `0.2.1` (`schema/v1` `1.7`, same HTTP contract, byte-identical `go/dist`).

### Added

- `TextColumn.Limit`, `DisabledWhen` with `WhenEq` / `WhenNeq` / `WhenIn` / `WhenNotIn` / `WhenFilled` / `WhenBlank`, `NewJSONInput` / `NewInputJSON` and `NewJSONEntry`, `SelectFilter.Default` / `TernaryFilter.Default`, `TableWidget.Query` (inside a where group, so an `OrWhere` in it never widens `Query(user)`), and `Resource.HiddenInNavigation`.

### Changed

- Same as `0.2.1`: a value sent for a disabled field is never written; `filter[name]=` (empty) means no filter.

## [0.2.1] - 2026-12-16

### Added

- Table cell text truncation (schema v1.7): `TextColumn::limit(n)` in Rust and `TextColumn.Limit(n)` in Go (`1..=500`, enforced at boot), emitting `limit` in `_schema` while keeping full untruncated text in `_rows`, `TableWidget`, and CSV exports.
- Conditional field locking (schema v1.7): `.disabled_when(When<M>)` with `When::eq`, `When::neq`, `When::is_in`, `When::not_in`, `When::filled`, and `When::blank` in Rust, and `.DisabledWhen(Condition)` with `WhenEq`, `WhenNeq`, `WhenIn`, `WhenNotIn`, `WhenFilled`, and `WhenBlank` in Go. Boot checks enforce same-form targets (across sections/tabs), forbid self-targets and chaining, restrict value operators to single-value fields with matching types and static option membership, and reject unsupported placements in `0.2.1` (`FileUpload`, join-table `MultiSelect`, custom action dialogs, and relation manager forms). On create and update, the server evaluates conditions against the merged state and drops submitted values for locked fields (preserving stored values on update and falling back to defaults or empty on create) after checking permissions (`403` before `422`).
- JSON form field and infolist entry (schema v1.7): `JsonInput::make` / `JsonInput::make_untyped` (`.rows(4..=30)`, `.default(..)`) and `JsonEntry::make` (`.placeholder(..)`) in Rust, and `NewJSONInput` / `NewInputJSON` (`.Rows(4..=30)`, `.Default(..)`) and `NewJSONEntry` (`.Placeholder(..)`) in Go, supporting `serde_json::Value`, `String`, `laravel::db::Json<T>` in Rust and `json.RawMessage`, `string`, `db.JSON[T]` in Go (and nullable variants) across SQLite, PostgreSQL, and MySQL / MariaDB. Reads emit 2-space pretty-printed JSON (`null` stays `null`); writes treat empty strings as empty (applying `required` when declared), return locale-aware `422` syntax errors with line and column, cap payloads at `65536` bytes (`422`), and store compact parsed JSON.
- Table filter defaults and empty filter clearing (schema v1.7): `SelectFilter::default` and `TernaryFilter::default` in Rust (`SelectFilter.Default` and `TernaryFilter.Default` in Go), with boot validation against static select options; `_rows` and `_export` treat an empty `filter[name]=` query parameter as unfiltered for both select and ternary filters without auto-applying defaults on the server.
- Scoped `TableWidget` query narrowing (schema v1.7): `TableWidget::query(|q, user| ...)` in Rust and `TableWidget.Query(func(ctx, q, user) ...)` in Go, applied strictly after `Resource::query(user)` and soft-delete live filtering (wrapped in `WhereGroup` on Go so `OrWhere` cannot escape resource scope), keeping widget query errors isolated as widget `500` responses.
- Navigation-hidden resources (schema v1.7): `Resource::HIDDEN_IN_NAVIGATION` in Rust and `Resource.HiddenInNavigation` in Go to omit auxiliary resources from `_schema` navigation (dropping empty groups and skipping `navigation_badge`) while keeping direct URLs, permissions, global search, and relationship lookups unchanged.
- Shop examples (`examples/shop` and `go/examples/shop`) and 4-edition docs (`site/content/docs/{rust,go}/{vi,en}/**`) updated across all schema v1.7 features.

### Changed

- `_records` create and update ignore a value sent for a field marked `disabled`, in Rust and Go, as they do for a field that `disabled_when` locks. The renderer never sends disabled fields; before, a client that sent one anyway had it written.
- CI runs the Rust and Go suites (library and Shop example) on PostgreSQL 18 and MySQL 8.4 on every pull request (`.github/workflows/ci-db.yml`), beside the SQLite runs; each job starts its own throwaway servers on loopback (`scripts/ci-services.sh`) and deletes them at the end.
- The roadmap lists the 0.3 platform ideas (multi-tenancy, real-time collaboration, plugins, public API generation, AI assistant) as under consideration with no date.

## [go/v0.2.0] - 2026-12-16

The Laravel Go version (`go/`, module `github.com/tinovn/tinoleaf/go`), same scope as `0.2.0` (`schema/v1` `1.1`–`1.6`, same HTTP contract, and the byte-identical embedded renderer bundle in `go/dist`).

### Added

- Custom actions (`NewAction`, `NewActionWithInput`, `NewBulkAction`, `NewBulkActionWithInput`, `NewHeaderAction`, `NewHeaderActionWithInput`, `ActionContext`, `ActionOutcome`), view page and infolists (`Table.ViewAction`, `Resource.Infolist`, `NewInfolist`, `NewInfolistSection`, `NewTextEntry`, `NewNumberEntry`, `NewMoneyEntry`, `NewBadgeEntry`, `NewBooleanEntry`, `NewDateEntry`), and array/choice inputs (`NewMultiSelect`, `NewMultiSelectRelation`, `NewCheckboxList`, `NewRadio`, `NewTagsInput`). Schema v1.2 (and v1.4 for join-table `NewMultiSelectRelation`).
- Form layout (`Form.Columns(1..4)`, `Form.Tab` / `Form.Tabs`, `NewTab`, `Section.Columns(1..4)`, `Section.Fieldset`, `NewFieldset`, `.ColumnSpan(..)`), soft deletes and trash (`Resource.SoftDelete`, `Resource.CanRestore`, `Resource.CanForceDelete`, `Table.RestoreAction`, `Table.ForceDeleteAction`, `Table.BulkRestoreAction`, `Table.BulkForceDeleteAction`, plus `make:tinoleaf-resource --generate` soft-delete output), and chart widgets (`NewChartWidget`, `NewChartData`, `NewChartSeries`, `ChartRange`). Schema v1.3.
- Relation managers (`Resource.Relations`, `NewHasMany`, `NewBelongsToMany`, `.AllowOnView()`), CSV export and import (`Table.ExportCSV`, `NewCSVExport`, `Table.ImportCSV`, `NewCSVImport`), panel-wide global search (`Resource.GlobalSearchColumns`, `Resource.GlobalSearchSubtitle`, `Panel.GlobalSearchPlaceholder`), and automatic Vietnamese translation of all 138 default English validation templates when `Panel.Locale` is `tinoleaf.Vi`. Schema v1.4.
- File and image uploads (`NewFileUpload`, `NewImageColumn`, `NewImageEntry`, `tinoleaf:prune-uploads`), multiple panels per user type (`tinoleaf.New(panels...)`, `Panel.BrandColor`, `make:tinoleaf-resource --panel=<slug>`), and database notifications (`Panel.DatabaseNotifications`, `Panel.NotificationsPollSeconds`, `CreateNotificationsTable`, `NewPanelNotification`). Schema v1.5.
- Vietnamese accent-insensitive search on PostgreSQL and MySQL / MariaDB alongside `go/sqlitefold`, tested through `TINOLEAF_TEST_DATABASE_URL`, plus profile page (`Panel.Profile`, `NewProfile`), TOTP two-step sign-in (`Profile.TwoFactor`, `CreateTwoFactorTable`, `tinoleaf:reset-2fa`), signed-in sessions (`Profile.Sessions`), staff area (`Panel.StaffArea`, `Panel.EnvironmentLabel`, `Panel.UserRoles`), `Panel.DemoLogin`, `Panel.AssetPrefix`, and the expanded `go/examples/shop` (`/admin` and `/warehouse` panels, `.env.postgres.example`, `.env.mysql.example`). Schema v1.1 and v1.6.

### Changed

- The repository is now public under the MIT license: `go get github.com/tinovn/tinoleaf/go@go/v0.2.0` works directly without `GOPRIVATE`.
- Go refuses a custom action input type that defines an `Authorize` method, because `CanRun` is the single authorization check for actions.
- Same behavioral changes as `0.2.0`: NFKD accent- and width-normalized sign-in rate-limit key (`loginRateKey`), removed non-SQLite startup warning, and `403` on `_schema?page={resource}/{key}/edit` when `CanUpdate` refuses.

### Known limitations

- Same as `0.2.0`: CI runs SQLite by default while PostgreSQL 18 and MySQL 8.4 run via `TINOLEAF_TEST_DATABASE_URL`; one resource per model within a panel; relationship columns are not sortable or searchable; no widget query caching or aggregate/computed columns; the `50 / hour` account ceiling can be triggered from ~3 IPs; sessions require `SESSION_DRIVER=database` with revoke-other-sessions only; `NewFileUpload` is allowed only on a resource's own form; integers above `2^53 − 1` are not capped by inputs.

## [0.2.0] - 2026-12-16

### Added

- Custom actions (schema v1.2): row, page header, list header, and bulk actions in Rust (`Action::make`, `Action::with_input`, `BulkCustomAction::make`, `BulkCustomAction::with_input`, `HeaderAction::make`, `HeaderAction::with_input`, `ActionContext`, `ActionOutcome`, `Table::action`, `Table::bulk_action`, `Table::header_action`, `Resource::header_actions`) and Go (`NewAction`, `NewActionWithInput`, `NewBulkAction`, `NewBulkActionWithInput`, `NewHeaderAction`, `NewHeaderActionWithInput`, `ActionContext`, `ActionOutcome`, `Table.Action`, `Table.BulkAction`, `Table.HeaderAction`, `Resource.HeaderActions`) with confirmation dialogs, type-to-confirm, required reason (`min_reason`), and typed dialog forms. `POST {path}/_action/{resource}/{action}` checks in fixed order: action exists (`404`), `can_view_any` (`403`), scope in `query(user)` (`404`, 1–100 ids), `can_run` before input validation (`403`, never `422`), reason (trimmed, up to 1,000 characters), and dialog fields / relationship keys (`422`). Handlers run in one transaction (single-record writes leaving `query(user)` roll back with `403`; bulk actions skip refused records and report counts), rows carry `_can.actions`, and dialog relationship selects load options via `?action=`.
- View page and read-only infolists (schema v1.2): `ViewAction`, `Resource::infolist`, `Infolist`, `InfolistSection`, `TextEntry`, `NumberEntry`, `MoneyEntry`, `BadgeEntry`, `BooleanEntry`, and `DateEntry` in Rust (`Table.ViewAction`, `Resource.Infolist`, `NewInfolist`, `NewInfolistSection`, `NewTextEntry`, `NewNumberEntry`, `NewMoneyEntry`, `NewBadgeEntry`, `NewBooleanEntry`, `NewDateEntry` in Go), serving `GET {path}/_infolist/{resource}/{key}` behind `can_view_any`, `query(user)`, and `can_view`, with page header actions reloading the record afterwards.
- Array and choice form fields (schema v1.2, join-table support in v1.4): `MultiSelect` (`MultiSelect::make`, `MultiSelect::belongs_to_many`), `CheckboxList`, `Radio`, and `TagsInput` in Rust (`NewMultiSelect`, `NewMultiSelectRelation`, `NewCheckboxList`, `NewRadio`, `NewTagsInput` in Go), backed by `FieldValue` (scalar or string list). Relationship choices on JSON list columns are checked against the target resource's `query(user)` (`multi_labels` names only visible records), and join-table multi-selects read and write within the related resource's scope while preserving attached keys the editor cannot see.
- Form layout (schema v1.3): 1–4 column grids, tabs, and fieldsets in Rust (`Form::columns`, `Form::tab`, `Form::tabs`, `Tabs`, `Tab::make`, `Section::columns`, `Section::fieldset`, `Fieldset::make`, `.column_span(..)`) and Go (`Form.Columns`, `Form.Tab`, `Form.Tabs`, `NewTab`, `Section.Columns`, `Section.Fieldset`, `NewFieldset`, `.ColumnSpan(..)`), with jump-to-first-error in the renderer and boot checks forbidding mixed top-level sections/fields with tabs or out-of-range column counts/spans.
- Soft deletes and trash (schema v1.3): `Resource::soft_delete_column`, `Resource::can_restore`, `Resource::can_force_delete` (deny by default), `RestoreAction`, `ForceDeleteAction`, `BulkRestoreAction`, and `BulkForceDeleteAction` in Rust (`Resource.SoftDelete`, `Resource.CanRestore`, `Resource.CanForceDelete`, `Table.RestoreAction`, `Table.ForceDeleteAction`, `Table.BulkRestoreAction`, `Table.BulkForceDeleteAction` in Go). Default reads hide trashed records (`_rows`, `_options`, related titles, table widgets), `_rows` takes `?trashed=without|with|only` (`422` otherwise), delete moves live records to the trash, restore and force delete take only trashed records in one transaction (`409` on foreign-key restriction), edit and view open trashed records with `page.trashed`, and `make:tinoleaf-resource --generate` emits trash actions and refusing policies when the model has `deleted_at`.
- Chart widgets (schema v1.3): `ChartWidget::make`, `ChartData`, `ChartSeries`, `ChartVariant` (`bar`, `grouped_bar`, `line`, `area_hero`), `ChartValueFormat` (`number`, `money`, `percent`), `.ranges(..)` / `.default_range(..)`, `.can_view(..)`, and `.load(..)` in Rust (`NewChartWidget`, `NewChartData`, `NewChartSeries`, `ChartRange` in Go). `GET {path}/_widgets/{id}?range=` checks `can_view` (`403`) before `range` (`422`), and data errors stay an isolated `500` for that widget.
- Relation managers (schema v1.4): `Resource::relations`, `RelationManager::has_many`, and `RelationManager::belongs_to_many` (`HasManyRelation`, `BelongsToManyRelation`, `.allow_on_view()`) in Rust (`Resource.Relations`, `NewHasMany`, `NewBelongsToMany`, `.AllowOnView()` in Go), serving `_relations/{resource}/{parent}/{relation}/…` for rows, create, update, delete, attach options, attach, and detach. Checks run parent first (`view_any`, `query`, `view`, relation), then child `view_any`, then parent `update` before writes (`403` before `422`); children come from the child's `query(user)` narrowed to the parent, and the server binds the parent foreign key automatically.
- CSV export and import (schema v1.4): `Table::export_csv` / `CsvExport::make` and `Table::import_csv` / `CsvImport::make` in Rust (`Table.ExportCSV` / `NewCSVExport` and `Table.ImportCSV` / `NewCSVImport` in Go) on `GET {path}/_export/{resource}`, `GET {path}/_import/{resource}/template`, and `POST {path}/_import/{resource}`. Permission is checked before query or file reading (`403` before `413` and `422`), rate limited to 10 requests/minute per user; exports follow the `_rows` pipeline within `query(user)` using only declared columns and neutralize formula-like cells against CSV injection; imports validate every row like a create request in one transaction (all or none; row errors keyed by column, whole-row errors by `_row`).
- Panel-wide global search (`⌘K`, schema v1.4): `Resource::globally_searchable_columns`, `Resource::global_search_subtitle`, and `Panel::global_search_placeholder` in Rust (`Resource.GlobalSearchColumns`, `Resource.GlobalSearchSubtitle`, `Panel.GlobalSearchPlaceholder` in Go) on `GET {path}/_search?q=` (60/minute per user, up to 5 hits per resource and 20 total, respecting `can_view_any`, `query(user)`, and trash, with boot checks blocking sensitive columns).
- Vietnamese validation messages: automatic translation of all 138 default English validation templates from `laravel-rust` 0.3 and `go.laravel.com` v0.3.0 when the panel locale is Vietnamese (`Locale::Vi` / `tinoleaf.Vi`), substituting form and action-dialog field labels for `:attribute` while leaving custom messages untouched.
- File and image uploads (schema v1.5): `FileUpload::make(..)` / `tinoleaf.NewFileUpload(&..)` (`.image()`, `.multiple()`, `.max_files(..)`, `.max_kb(..)`, `.accepted_types(..)`, `.disk(..)`, `.directory(..)`), `ImageColumn` (`Row.media`), and `ImageEntry`. A file goes first to `_uploads/{resource}/{field}` (`?record=` on an edit page), which checks create or update before reading it, reads its type from its first bytes, refuses SVG, HTML, and scripts, limits images to 8192 × 8192, and keeps it in `tinoleaf-staging/` under a random id with a note of who sent it; saving a record takes only that user's ids for that field or the record's own paths (`422` otherwise), copies the file under a random 40-character name, and removes replaced files after the write (force delete removes files after commit). `_files/{resource}/{key}/{field}` sends a file only to users who may view the record, inline for raster images and as a download otherwise, with `nosniff` and a `sandbox` policy. `tinoleaf:prune-uploads` removes staged files no record took. Boot refuses types that run script, folders outside the disk, image columns or entries without a file field, and file fields in relation managers or action dialogs.
- Multiple panels per user type (schema v1.5): panels of one user type side by side (such as `/admin` and `/warehouse`), each with its own access check; `_schema` lists in `Page.panels` the panels the user may open so the top bar switches between them, `Panel::brand_color` / `Panel.BrandColor` sets a panel's brand colour (`#` and six hex digits, contrast kept at WCAG AA), each panel shows its own logo on the sign-in page, and `make:tinoleaf-resource --panel=<slug>` writes into that panel's folder. Duplicate ids or paths, nested panels, and panels under `/vendor` stop the boot.
- Database notifications (schema v1.5): `Panel::database_notifications()` / `Panel.DatabaseNotifications()` (and `.notifications_poll_seconds(..)` / `.NotificationsPollSeconds(..)`) adds a bell with each user's inbox of the panel (`_notifications`, `_notifications/{id}/read`, `_notifications/read-all`; `Page.notifications` carries the unread count), stored in the table that `tinoleaf::notifications::create_table` / `tinoleaf.CreateNotificationsTable` makes. Send with `PanelNotification::success(..).body(..).href(..).send(panel_id, &user)` / `tinoleaf.NewPanelNotification(..).Send(ctx, panelID, user)`; `href` must be a path inside the app. Every query names the panel and the user, so another user's or another panel's notification answers `404`.
- Profile page (schema v1.6): `Panel::profile(Profile::new())` / `Panel.Profile(tinoleaf.NewProfile())` at `{path}/profile`, linked from the account menu: change the password after the current one (`.password_min_length(..)` / `.PasswordMinLength(..)`, 8–128 characters, default 12, at most 72 bytes); the framework then gives the session a new id and ends the user's other sessions and remember cookies. Every request that weakens or resets the account asks for the current password again, five tries per 15 minutes.
- Two-step sign-in with an authenticator app (schema v1.6): `Profile::two_factor(issuer)` / `.TwoFactor(issuer)`, kept in the table that `tinoleaf::two_factor::create_table` / `tinoleaf.CreateTwoFactorTable` makes (secret encrypted with the app key, recovery codes hashed). `_login` answers `200 {"two_factor_required": true}` and the sign-in waits five minutes in the session for `_login/2fa`: RFC 6238 codes (each time step once) or one of eight recovery codes (each once), five tries per account and per IP, access and `login_guard` checked again. One panel offering it makes every panel of that user type ask. `tinoleaf:reset-2fa <email or id>` turns it off from the shell. The user type must be a model whose key is its auth id.
- Signed-in sessions (schema v1.6): `Profile::sessions()` / `.Sessions()` (database session driver): device, IP, and last activity of each live session, never the session id, and a button that ends the others (by storing the password again with a new hash; no per-session revoke).
- Staff area and user roles (schema v1.6): `Panel::staff_area()` / `Panel.StaffArea()`, `Panel::environment_label(..)` / `Panel.EnvironmentLabel(..)` (1–40 characters) in `PanelInfo`, and `Panel::user_roles(..)` / `Panel.UserRoles(..)` showing the user's roles as one line in the account menu (`Me.roles`; empty shows none).
- Vietnamese accent-insensitive search on PostgreSQL and MySQL / MariaDB in both Rust (`crates/tinoleaf`) and Go (`go/`): PostgreSQL folds columns in one `translate(lower(cast("table"."column" as text)), ...)` call and MySQL / MariaDB uses backtick-quoted `` `table`.`column` `` with nested `replace()` around `lower(cast(... as char))` (`like ? escape '\\'` in Go), derived from the same 134-letter + 8 combining-mark (`U+0300..U+0323`) folding table used for the bound query across `_rows`, `_options`, `_relations`, `_export`, and `_search`. Both test suites and both Shop examples run against SQLite, PostgreSQL, and MySQL via `TINOLEAF_TEST_DATABASE_URL` (and `TINOLEAF_TEST_DB_CONNECTION` on Rust), with `.env.postgres.example` and `.env.mysql.example` added to `examples/shop` and `go/examples/shop`, plus `guides/databases-and-search` docs on the site.
- `Panel::demo_login` (Rust) and `Panel.DemoLogin` (Go) (schema v1.1): a public demo lists up to five shared accounts in `Boot.demo_logins`; the login page fills the first one and lets the visitor pick another. The Shop examples read them from `DEMO_LOGINS` (`Label|email|password;…`). Never set on a real panel: the passwords reach every visitor.
- `Panel::asset_prefix` (Rust) and `Panel.AssetPrefix` (Go) to prepend a reverse-proxy subpath prefix (such as `/rust` or `/go`) to `/vendor/tinoleaf/` asset URLs in the HTML shell while keeping content hashes, same-origin CSP `'self'`, and app asset serving at `/vendor/tinoleaf/` (validated at boot; documented in `schema/v1/http-contract.md` §2).
- Shop examples (`examples/shop` and `go/examples/shop`): expanded across all `0.2.0` features — order custom actions (confirm & ship, cancel with reason, bulk mark paid), view pages and infolists (orders, customers, products, warehouse orders), product tabs with a 3-column fieldset, `TagsInput`, `CheckboxList`, `MultiSelect` (allergens and join-table tags), `Radio` customer tier, soft deletes on products with two seeded trashed 2025 mooncakes, full-width daily paid revenue `ChartWidget` (7/14/30 days) and full-width latest orders table, relation managers (customer orders, category products, product tags), topbar global search, CSV export (orders `don-hang.csv`, customers, products) and CSV import (products), product image upload and thumbnails, admin notifications, a second panel `Bếp & Kho` at `/warehouse` (`#0f766e`) for kitchen and stock staff (`kho@example.com`), a staff table for the owner with "Khoá tài khoản" (5–500 character reason; ends sessions and remember token immediately, nobody locks themselves) and "Mở khoá", roles in the account menu, and the profile page with two-step sign-in and sessions on both panels (off when `DEMO_LOGINS` or `WAREHOUSE_DEMO_LOGINS` is set).
- `site/`: Playwright end-to-end suite (`site/e2e/site.spec.ts`), nginx-equivalent static preview server (`site/scripts/serve-out.mjs`), per-page CSP `script-src` SHA-256 meta injection (`site/scripts/csp-meta.mjs`), `sitemap.xml`, `robots.txt`, Vietnamese 404 page (`/vi/404.html`), and `site/README.md`.

### Changed

- Sign-in counters by account now share one key for every spelling of an email: Unicode compatibility form (NFKD), combining marks dropped, `đ` → `d`, lower case. On a users table whose collation ignores accents and width (MySQL `utf8mb4_0900_ai_ci`), `ádmin@x`, `a\u0301dmin@x` and full-width `ａｄｍｉｎ@x` no longer get separate guesses.
- Removed the `0.1.0` non-SQLite startup warning (`search ignores Vietnamese marks only on SQLite`) in `crates/tinoleaf/src/provider.rs` and `go/http_routes.go`, and updated `schema/v1/http-contract.md` §5 to specify uniform Vietnamese accent-insensitive search across SQLite, PostgreSQL, and MySQL / MariaDB.
- `_schema?page={resource}/{key}/edit` now answers `403` to a user who may view the record but not update it (`can_update` / `CanUpdate`), in Rust and Go. Before, it sent the edit form with `can.update: false`, the renderer drew a save button and its option lists failed with `403`; writes were already refused. Such users open the view page.
- `site/`: migrated from Vite SPA to Next.js 16 App Router static export (`output: "export"`, `trailingSlash: false`) emitting full static HTML to `site/out/` with static `<html lang="en|vi">`, Metadata API SEO tags (canonical, `hreflang`, Open Graph, Twitter card), synchronous `/theme-init.js` dark-mode init, equal Laravel for Rust and Laravel Go coverage on Home synced with `tinoleaf:stack`, and full-width balanced layouts across 1920, 1440, and 390 viewports.

### Known limitations

- `laravel-rust` is pinned to `>=0.3.0, <0.4`, and `tinoleaf` enables only the `database` feature so it cannot compile standalone without an application or test target enabling a database driver feature (`Cargo.toml`, `crates/tinoleaf/Cargo.toml`, `docs/quyet-dinh.md` §1–§2).
- GitHub Actions CI (`ci-rust.yml`, `ci-go.yml`) runs SQLite by default; PostgreSQL (tested on PostgreSQL 18) and MySQL (tested on MySQL 8.4) suites run via `TINOLEAF_TEST_DATABASE_URL` (and optionally `TINOLEAF_TEST_DB_CONNECTION` on Rust). Accent-insensitive search folds Vietnamese letters and combining marks only (not other diacritic scripts) and scans rows unless an expression index (`pg_trgm` GIN on PostgreSQL) or generated column (MySQL) is added.
- At most one resource per model is permitted within a single panel (`Panel::check` rejects a duplicate model in the same panel because related titles and `_options` resolve resources by model; separate panels in the same application may each register a resource for the same model).
- Relationship columns (`belongs_to`) cannot be marked `sortable` or `searchable`, table `per_page` is restricted to `10`, `25`, `50`, or `100`, and aggregate columns over relationships (counts, sums, latest values) and computed columns are not available yet.
- `FileUpload` is supported only on a resource's own form (not in relation manager forms or action dialogs), and `MultiSelect::belongs_to_many` / `NewMultiSelectRelation` is supported only on a resource form (not in action dialogs).
- Dashboard widget queries (`StatsWidget`, `TableWidget`, `ChartWidget`) are not cached and run on each dashboard load.
- Successful sign-ins clear the account-and-IP (`5 / 15 min`) and account (`50 / 60 min`) counters, while the per-IP counter (`20 / 15 min`) is not refunded because `laravel-rust` `0.3.0` does not expose `Bucket::give_back`. An attacker knowing an admin email can still reach the `50 / hour` account ceiling from ~3 IP addresses (no known-device cookie or unlock command yet). `Auth::validate` rehashes outdated password hashes on match, and the cache-store boot check inspects only the top-level default store (not child stores inside `Failover` or `Custom`).
- The profile page requires a user model whose primary key is its auth id; signed-in sessions require `SESSION_DRIVER=database` and sign out all other sessions together (no per-session revoke). `tinoleaf:install` still emits `login_guard` checks refusing `users.two_factor_secret` / `users.two_factor_confirmed_at` if those framework columns exist on `User` (Tinoleaf's built-in 2FA stores its state in `tinoleaf_two_factor`).
- `make:tinoleaf-resource --generate` parses model source files directly (no database schema fallback), omits unsupported field types (enums, `usize`, `Json` in Rust) and `owner_key` `exists` rules for manual review, and uses basic English pluralization in Rust; `tinoleaf:install` writes `make:tinoleaf-user` only when `User` matches the starter fields.
- Integer money and number inputs do not cap values at `2^53 − 1` (`Number.MAX_SAFE_INTEGER`), and record updates do not acquire a row-level `SELECT ... FOR UPDATE` lock.
- Rust crates are installed via git (`tag = "v0.2.0"`) and are not published on `crates.io` yet.

## [go/v0.1.0] - 2026-12-14

The Laravel Go version (`go/`, module `github.com/tinovn/tinoleaf/go`), same scope as `0.1.0`.

### Added

- Package `tinoleaf.New(panels...)` for `laravel.Options.Packages` on `go.laravel.com v0.3.0` (Go 1.27): panel routes under each panel's path, the renderer bundle under `/vendor/tinoleaf/` (`go/dist`, identical to `crates/tinoleaf-react/dist`, checked in CI), a boot check of the renderer's schema version, and `tinoleaf:install`, `make:tinoleaf-resource`.
- Typed builders: `NewPanel[U]`, `Resource[M, U]` (required `Query` and five `auth.Ability` policies, `CreateWith` / `UpdateWith`, optional `Delete` and `NavigationBadge`), text, number, money, badge, toggle and date columns, select and ternary filters, text, textarea, select, toggle, number, money, date and date-time inputs, sections; field types are checked by generics at compile time and the panel is checked at boot with fix-it messages.
- The same HTTP contract as Rust: `_login`, `_logout`, `_me`, `_schema`, `_rows`, `_records`, `_action/{resource}/bulk_delete`, `_options`, `_widgets`, with sign-in throttling before password checks, a uniform `422` for every sign-in refusal, permission before validation, `Query(user)` on every load, relationship values checked against the target resource, scope rollback on writes, and the security headers on every panel response.
- Dashboard widgets: `NewStatsWidget` (number, money, percent; trend or badge chip) and `NewTableWidget` (latest records through the resource's `Query`); failures answer a generic `500` and are reported once.
- Accent-insensitive search: `go/fold` (Vietnamese letters and combining marks) and `go/sqlitefold`, which registers the SQLite function `tinoleaf_fold`; without it, nested `replace()`; other databases use `LIKE` with a boot warning.
- Generators that never overwrite files: `tinoleaf:install` (panel, admin policy from the `User` model with deny-by-default fallbacks, `make:tinoleaf-user`, a test) and `make:tinoleaf-resource Model [--generate]` (resource and inputs from the model's fields, sensitive fields left out, policies that refuse everything).
- `go/examples/shop`: the Rust Shop in Go (SQLite, Vietnamese data, four resources, dashboard, tests); `scripts/e2e.sh` with `E2E_SHOP=go` runs the renderer's end-to-end suite against it unchanged.

### Known limitations

- Same as `0.1.0`: PostgreSQL and MySQL are not tested (search keeps Vietnamese marks there), no chart widgets, no custom actions, no aggregate columns through relationships; planned for 0.2.0.
- Someone who knows an admin's email can keep that account at `429` from about three IP addresses (the account limit of 50 per hour), as in `0.1.0`; a known-device cookie or an unlock command is planned for 0.2.0.
- The repository and the module are private; the module is not on the public Go proxy.

## [0.1.0] - 2026-12-14

### Added

#### Schema v1 and HTTP contract

- Language-neutral JSON Schema 2020-12 contract (`schema/v1/tinoleaf.schema.json`), fixtures (`schema/v1/fixtures/`), generated TypeScript definitions (`schema/v1/types.gen.ts`), and additive evolution rules (`schema/v1/CHANGELOG.md`).
- HTTP contract (`schema/v1/http-contract.md`) defining the HTML shell with `data-boot`, JSON endpoints (`_login`, `_logout`, `_me`, `_schema`, `_rows`, `_records`, `_action/{resource}/bulk_delete`, `_options`, `_widgets`), CSRF token handling, authorization-before-validation ordering, and error payloads.

#### Typed builders and `Resource` trait

- `Panel` builder (`Panel::make`, `path`, `brand`, `logo_url`, `locale`, `timezone`, `access`, `login_guard`, `navigation_group`, `resource`, `widget`) defaulting to Vietnamese (`Locale::Vi`) and `Asia/Ho_Chi_Minh`, validated at startup by `Panel::check`.
- `Resource` trait requiring explicit `query(user)` row scoping, all five policy checks (`can_view_any`, `can_view`, `can_create`, `can_update`, `can_delete`) with no permissive defaults, typed `CreateInput` and `UpdateInput`, model-level `create` / `update` / `delete`, and optional `navigation_badge`.
- Typed table builders accepting model columns at compile time: `Table`, `TextColumn`, `NumberColumn`, `MoneyColumn`, `BadgeColumn`, `ToggleColumn`, `DateColumn`, `SelectFilter`, `TernaryFilter`, `EditAction`, `DeleteAction`, and `BulkDeleteAction`.
- Typed form builders accepting model columns at compile time: `Form`, `Section`, `TextInput`, `Textarea`, `Select`, `Toggle`, `NumberInput`, `MoneyInput`, `DatePicker`, and `DateTimePicker`.

#### Provider, login, session, and security headers

- `TinoleafServiceProvider::<R>` registering panel routes, vendor assets under `/vendor/tinoleaf/`, console commands, compile-time renderer schema version checks, and boot checks for `Panel::check`, duplicate panel user types, and `discard` / `memory` cache stores.
- Dedicated panel sign-in (`POST {path}/_login`) and sign-out (`POST {path}/_logout`) checking atomic IP (`20` per `15` minutes, IPv6 `/64`), account-and-IP (`5` per `15` minutes) and account (`50` per `60` minutes) rate limits before password verification, verifying credentials via `Auth::validate` plus `access` and `login_guard` before opening a session, rotating the session ID on sign-in, and returning one uniform `422` error when credentials or panel access checks fail without logging out an existing application session.
- Request-level `PanelAccess` middleware enforcing authentication (`401`), `access`, and `login_guard` (`403`) on every panel endpoint, plus `GET {path}/_me` for the signed-in user.
- Security headers middleware prepended to the panel path (`Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, and `Cache-Control: no-store`), applied to HTML, JSON, and framework error responses alike.

#### Tables, forms, and VND money

- Paginated resource lists (`GET {path}/_rows/{resource}`) projecting only declared columns and per-row `_can` flags, with strict primary-key tie-breaking, whitelist-validated `sort` and `filter[name]` parameters, `per_page` clamping (`10`, `25`, `50`, `100`), and `belongs_to` relationship titles loaded through the target resource's `query(user)` and `can_view_any`.
- Accent-insensitive and case-insensitive Vietnamese search on SQLite across `searchable` columns (`đ`/`Đ` and Unicode combining marks folded, `LIKE` wildcards escaped, `q` capped at 100 characters).
- Record read, create, update, and delete endpoints (`_records/{resource}` and `_records/{resource}/{key}`) enforcing `query(user)` scoping (`404` outside scope) and policy checks (`403`) before input validation (`422`), with canonical key parsing and partial `PATCH` updates via `Sometimes<T>`. Relationship values must be records the user may list in the related resource, and a write that would move the record outside `query(user)` is rolled back with `403`.
- Transactional bulk delete (`POST {path}/_action/{resource}/bulk_delete` for 1–100 IDs) checking `query(user)` across the batch, applying per-record `can_delete`, and reporting exact deleted vs skipped counts.
- Remote relationship option lookup (`GET {path}/_options/{resource}/{field}`) for form fields and table filters, scoped by both the caller's permission and the target resource's `query(user)` and `can_view_any` (up to 50 choices).
- Integer money handling (`MoneyColumn`, `MoneyInput`) defaulting to `VND` (`min(0)` by default) with locale-aware formatting and VND input handling in the renderer.

#### Dashboard widgets

- `StatsWidget` and `Stat::number`, `Stat::money`, and `Stat::percent` builders computed asynchronously with `WidgetContext` (`user`, `timezone`), supporting percentage `.trend(..)` chips and explicit `.badge(..)` overrides.
- `TableWidget::<R>::latest(id, limit)` showing the latest 1–100 records through `R::query(user)` with declared columns, relationship titles, and a link to the resource list.
- Per-widget `can_view` authorization in both `_schema` and `GET {path}/_widgets/{id}`, plus isolated `500` error reporting via `laravel::report` so one failing widget does not break others or leak SQL details.

#### Console commands and code generation

- `tinoleaf:install [--path=/admin] [--lang=vi|en]` generating `src/admin/mod.rs`, `src/admin/resources/mod.rs`, `src/policies/admin.rs`, `src/policies/mod.rs`, `src/console/make_tinoleaf_user.rs`, and `tests/admin_panel.rs` without overwriting existing files, inspecting `User` with `syn` to derive safe `view_panel` and `login_guard` defaults.
- `make:tinoleaf-resource <Model> [--generate] [--lang=vi|en]` generating a `Resource` implementation, `CreateInput` / `UpdateInput` structs, and a deny-by-default policy where all five permissions return `false`, while automatically excluding keys, timestamps, secrets, privilege flags, financial balances, personal identifiers, and `#[serde(skip)]` fields.
- `make:tinoleaf-user` application console command (scaffolded by `tinoleaf:install` when `User` matches the starter model) to create an administrator interactively.

#### Embedded renderer (`tinoleaf-react`)

- React 19 + Tailwind CSS v4 single-page renderer built on Tino Design System v2 (`renderer/`) and embedded into `crates/tinoleaf-react` via `laravel::embed!("dist")`, verified in CI by `pnpm check:dist` and `scripts/check-tino-ui.mjs`.
- Vietnamese and English UI strings, sign-in and no-access screens, dashboard, data tables with chips/select/ternary filters and IME-safe search, create/edit forms with field-level `422` validation errors and VND money inputs (a create leaves out empty fields, an edit sends only changed ones), single and bulk delete confirmations, one retry of a read after a CSRF `token-mismatch` (writes are never resent automatically), a `_me` check before every write so a tab never writes as a user who signed in elsewhere, unsaved forms kept on `401`, and empty/loading/error states.

#### Documentation site

- `site/`: Home and ten Docs pages (installation, quickstart, panels, resources, forms, tables, actions, widgets, access, commands) in English at `/` and Vietnamese at `/vi/`, built to static files that run under a `'self'`-only CSP. Rust samples are read from `examples/shop` at build time, so a page asking for a missing `// docs:start <id>` fails the build. The site is not published yet.

#### Shop example application

- `examples/shop` sample bakery app on Laravel for Rust and SQLite with `Category`, `Product`, `Customer`, and `Order` resources, deterministic Vietnamese seed data, dashboard stats compared with the same days of the previous month, a latest orders widget, a waiting-orders count in the menu, `shop:demo-users` helper, and integration tests validating permissions, security headers, and `schema/v1` compliance.

### Known limitations

- `laravel-rust` is pinned to `>=0.3.0, <0.4` because pre-1.0 minor releases can introduce breaking API changes (`docs/quyet-dinh.md` §1).
- `tinoleaf` enables only the `database` feature of `laravel-rust` and cannot be compiled standalone without an application or test target enabling a database driver feature (`docs/quyet-dinh.md` §2).
- Accent-insensitive Vietnamese search is implemented only on SQLite in `0.1.0` via nested `replace()` calls around `lower()` (full table scan); other database drivers use mark-sensitive `contains` and log a warning at boot (`docs/quyet-dinh.md` §2, §9).
- Relationship columns (`belongs_to`) cannot be marked `sortable` or `searchable` in `0.1.0`, table `per_page` is restricted to `10`, `25`, `50`, or `100`, and form layouts are restricted to `1` or `2` columns (`docs/quyet-dinh.md` §7).
- At most one panel per user type is supported in `0.1.0` because panels are registered in the service container by user type (`docs/quyet-dinh.md` §8).
- Successful sign-ins reset the account-and-IP and account login counters but still count toward the per-IP limit (`20` attempts per `15` minutes) because `laravel-rust` `0.3.0` does not expose `Bucket::give_back`, and multi-process deployments must configure a shared cache store (`database` or `redis`) instead of `memory` (`docs/quyet-dinh.md` §8).
- `Auth::validate` rehashes outdated password hashes when a password matches, making a correct password check slightly slower even for users denied panel access, bounded by the account and IP rate limits (`docs/quyet-dinh.md` §8).
- At most one resource per model is permitted in a panel in `0.1.0` (`Panel::check` rejects a duplicate model) (`docs/quyet-dinh.md` §9).
- Dashboard widget queries are not cached in `0.1.0` and run on each dashboard load (`docs/quyet-dinh.md` §10).
- The generated `login_guard` rejects users with two-factor authentication enabled (`two_factor_secret` or `two_factor_confirmed_at`) because `0.1.0` has no two-factor sign-in step (`docs/quyet-dinh.md` §11).
- `make:tinoleaf-resource --generate` parses `src/models/<model>.rs` directly (with no database schema fallback if the file is missing), omits unsupported field types (such as enums, `usize`, or `Json`) and `owner_key` `exists` rules for manual review, uses basic English pluralization, and `tinoleaf:install` writes `make:tinoleaf-user` only when `User` matches the starter fields (`docs/quyet-dinh.md` §11).
- Aggregate columns over relationships (counts, sums, latest values) and computed columns are not available in `0.1.0` (`docs/quyet-dinh.md` §12).
- Accent-insensitive search folds Vietnamese letters only; integer amounts above 2^53 − 1 are not capped by inputs; the boot check of cache stores does not look inside `Failover` or `Custom` stores (`docs/quyet-dinh.md` §13).
