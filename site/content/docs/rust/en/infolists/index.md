---
title: Infolists
navTitle: Overview
sectionTitle: Infolists
description: Declare read-only record detail layouts with Infolist, InfolistSection, aside cards, and eight typed Rust entry builders.
order: 55
---

`Resource::infolist` constructs an `Infolist<Self::Model>` describing the cards and read-only entries drawn on the record view page `{path}/{slug}/{key}`. Just like `Table` and `Form`, every entry binds to a typed column of `Self::Model`, catching typos and mismatched types at `cargo build` time.

{{snippet:order-infolist}}

## Infolist component library {#component-library}

:::gallery infolists

## Methods on `Infolist` {#infolist-methods}

| Method | Purpose |
| --- | --- |
| `Infolist::new()` | Start an empty single-column infolist |
| `.columns(u8)` | Default number of entry columns inside main sections (`1`, `2`, or `3`; default `1`) |
| `.section(InfolistSection)` | Add a titled or untitled card (`InfolistSection::make("...")` or `InfolistSection::untitled()`) |
| `.entry(..)` | Append an entry to the last untitled, non-aside section (or create one) |
| `.is_empty()` | Returns `true` when no entries are declared |

## Organizing cards with `InfolistSection` {#infolist-section}

`InfolistSection` groups entries into cards following the detail page pattern:

- **Main column and `.aside()` sidebar:** when an infolist has both main sections and at least one `.aside()` section, the renderer arranges them in a two-column split grid that stacks cleanly on mobile viewports.
- **Key-value rows or 2–3 column grids:** a 1-column section (and `.aside()` by default) renders key-value rows separated by hairline dividers; 2- or 3-column sections render a responsive grid and honor `.column_span_full()` per entry.

```rust check="Infolist,InfolistSection,TextEntry,MoneyEntry,make,columns,section,description,aside,entry,label,mono,copyable,column_span_full"
Infolist::new()
    .columns(2)
    .section(
        InfolistSection::make("Order details")
            .description("Read-only summary of the order.")
            .entry(TextEntry::make(Order::code).label("Order code").mono().copyable())
            .entry(TextEntry::make(Order::code).label("Note").column_span_full()),
    )
    .section(
        InfolistSection::make("Order value")
            .aside()
            .entry(MoneyEntry::make(Order::total).label("Total")),
    )
```

| Method on `InfolistSection` | Purpose |
| --- | --- |
| `InfolistSection::make(title)` | Create a titled section card |
| `InfolistSection::untitled()` | Create a section without a card heading |
| `.description(text)` | Optional subtitle under the section title |
| `.aside()` | Place the section in the narrow right-hand column |
| `.columns(u8)` | Override entry columns (`1`, `2`, or `3`) for this section |
| `.entry(..)` | Append any of the eight `Entry` builders (`TextEntry`, `NumberEntry`, `MoneyEntry`, `BadgeEntry`, `BooleanEntry`, `DateEntry`, `ImageEntry`, `JsonEntry`) in declaration order |

## Page header and facts {#page-header}

What people look for first stands above the cards (Rust version, since `0.4.2`):

```rust check="Infolist,BadgeEntry,Fact,MoneyEntry,NumberEntry,DateEntry,CellNote,Icon,Hue,Color,make,tile,badge,option,subtitle,facts,note,new,color,hide_empty,label,Success,Danger,Clipboard,Blue"
infolist
    .tile(|_: &Order, _| Some((Icon::Clipboard, Hue::Blue)))
    .badge(BadgeEntry::make(Order::status).option("done", "Done", Color::Success))
    .subtitle(|order: &Order| Some(format!("Order {}", order.code)))
    .facts([
        Fact::make(MoneyEntry::make(Order::total).label("Total")),
        Fact::make(NumberEntry::make(Order::items_count).label("Items")),
        Fact::make(DateEntry::make(Order::due_on).label("Due")).note(|order: &Order, today| {
            (order.due_on < today).then(|| CellNote::new("overdue").color(Color::Danger))
        }),
    ])
    .hide_empty()
```

| Method | Purpose |
| --- | --- |
| `.tile(fn)` | Icon tile before the title. Default: the icon of the resource |
| `.badge(BadgeEntry)` | Status beside the title |
| `.subtitle(fn)` | A line under the title; `None` leaves it out |
| `.facts([..])` | Three to five values in a strip under the title, each with an optional colored `.note(..)`. `today` is the date in the panel's time zone |
| `.hide_empty()` | Leaves out entries without a value, and cards with nothing left. `false` and `0` are values. Default: a dash |
| `.relation_tabs()` | [Relations become tabs](/docs/rust/0.x/resources/relation-managers#on-the-view-page) of the page |

A fact is any entry but an image, JSON, or a React component. Facts and the status follow the same rules as other entries for related titles and hidden values. The quick view shows the cards only.

## Blocks about another record {#related-record}

A section or a fact can read another record, such as the customer of an order (Rust version, since `0.4.2`):

```rust check="Infolist,InfolistSection,TextEntry,MoneyEntry,DateEntry,NumberEntry,Fact,CellNote,Color,make,section,related,title,aside,lead,link,entry,label,display,color,facts,note,new,Danger"
infolist
    .section(
        InfolistSection::related(Order::customer_id, Customer::name)
            .title("Customer")
            .aside()
            .lead(|customer: &Customer| Some(customer.email.clone()))
            .link("Open profile", |customer: &Customer| Some(format!("/admin/customers/{}", customer.id)))
            .entry(
                TextEntry::make(Customer::phone)
                    .label("Phone")
                    .display(|customer: &Customer| Some(mask_vn_phone(&customer.phone))),
            )
            .entry(
                MoneyEntry::make(Customer::debt)
                    .label("Owes")
                    .color(|customer: &Customer, _| (customer.debt > 0).then_some(Color::Danger)),
            )
            .entry(DateEntry::make(Customer::since).label("Customer since")),
    )
    .facts([
        Fact::make(MoneyEntry::make(Order::total).label("Total")),
        Fact::make(NumberEntry::make(Order::items_count).label("Items")),
        Fact::related(Order::customer_id, MoneyEntry::make(Customer::paid).label("Paid so far"))
            .note(|customer: &Customer, _| Some(CellNote::new(format!("{} payments", customer.payments)))),
    ])
```

| Method | Purpose |
| --- | --- |
| `InfolistSection::related(key, name)` | A section about the record whose key is in the column `key`. `name` is the column shown as its name. Its entries take columns of that model |
| `.title(text)` | Heading of the section |
| `.lead(fn)` | Opens the section with the record: its initials, its name, and this second line. `None` leaves out the second line |
| `.lead_related(key, title)` | The same, with the second line from a record that the related one links to: `.lead_related(Person::company_id, Company::name)`. No second line when that record does not exist, the user may not view it, or its table masks the column |
| `.link(text, fn)` | A link at the end of the title row, on any section. A path of this site, by the [URL rule](/docs/rust/0.x/infolists/text-entry#url); `None` leaves it out |
| `Fact::related(key, entry)` | A fact about that record. `.note(..)` receives it too. Without a note, end with `.into()` |

- The model needs a resource in the panel. The record is read through it: `can_view_any`, `query(user)` outside the trash, and `can_view`.
- When there is no such record, or the user may not view it, the section and the fact are left out. The answer is the same in both cases, so it does not tell that a record exists.
- Sections and facts about one record load it once.
- Every entry works there but an image. A link inside the section, such as `.relationship(Company::name)`, starts from the related record.
- A fact about a total can read a database view: give it a model whose key is the key of the open record, and a read-only resource.

## Your own React component (`AppEntry`) {#app-entry}

`AppEntry` draws a React component of your app on the view page and in the quick view (Rust version, since `0.4`). It always takes the whole row.

```rust check="Infolist,AppEntry,TextEntry,make,entry,new,label"
infolist
    .entry(TextEntry::make(Order::code).label("Order code"))
    .entry(
        AppEntry::new("support.documents", |order: &Order, user: &User| {
            json!({ "order": order.id, "can_upload": OrderPolicy::update(user, order) })
        })
        .label("Documents"),
    )
```

- The closure receives the record and the current user, and runs only for a record this user may view. Its props reach the browser, so include only what this user may see.
- The component name follows the same rules as on [custom pages](/docs/rust/0.x/panels/custom-pages#app-blocks). `.label(..)` is optional. Use `.name(..)` when one component appears twice.
- After the component changes the record, call [`useRouter().refresh()`](/docs/rust/0.x/panels/custom-pages#app-blocks) so the entries beside it show the new values.
- Startup fails on a badly written name, two entries of the same name, or a closure that takes another user type than the panel's.

## Startup checks (`Panel::check`) {#boot-checks}

When the panel boots, `Panel::check` enforces these infolist invariants automatically:

1. Every `TextEntry::relationship(..)`, `InfolistSection::related(..)`, and `Fact::related(..)` must target a model registered as a `Resource` in the same panel.
2. Any resource whose `Table` attaches `ViewAction` must declare a non-empty `Resource::infolist`; otherwise boot fails with a clear hint to add `fn infolist`.
3. `Infolist::facts` holds three to five entries, none of them an image, JSON, or a React component.
4. `.lead(..)` and `.lead_related(..)` stand only in a section about another record, and such a section holds no image.
5. A column with `.display(..)` is shown by that entry alone, and not together with `.relationship(..)`.

:::cards
- resources/view-page | View page | Route `{path}/{slug}/{key}`, `ViewAction`, `_infolist` endpoint, and `can_view` enforcement.
- infolists/text-entry | TextEntry | Read-only text with monospace, copy button, placeholder, and `belongs_to` titles.
- infolists/badge-entry | BadgeEntry | Status pills mapping raw values to five semantic colors.
- infolists/image-entry | ImageEntry | Read-only same-origin image or image grid with a lightbox Dialog.
- forms/json-input | JsonInput & JsonEntry | Edit and display 2-space formatted JSON values on forms and infolists.
- resources/authorization | Authorization | Coordinate `can_view_any`, `can_view`, `can_update`, and `can_delete`.
:::
