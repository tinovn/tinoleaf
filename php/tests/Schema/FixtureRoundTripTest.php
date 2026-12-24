<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Schema;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Tinoleaf\Schema\BuiltinBulkAction;
use Tinoleaf\Schema\BuiltinRowAction;
use Tinoleaf\Schema\ChartVariant;
use Tinoleaf\Schema\ChartWidget;
use Tinoleaf\Schema\CustomAction;
use Tinoleaf\Schema\DateColumn;
use Tinoleaf\Schema\DateEntry;
use Tinoleaf\Schema\DateField;
use Tinoleaf\Schema\DatetimeField;
use Tinoleaf\Schema\Field;
use Tinoleaf\Schema\Fieldset;
use Tinoleaf\Schema\FileUploadField;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\JsonField;
use Tinoleaf\Schema\MoneyColumn;
use Tinoleaf\Schema\MoneyEntry;
use Tinoleaf\Schema\MoneyField;
use Tinoleaf\Schema\MultiSelectField;
use Tinoleaf\Schema\NumberColumn;
use Tinoleaf\Schema\Page;
use Tinoleaf\Schema\RadioField;
use Tinoleaf\Schema\RelationKind;
use Tinoleaf\Schema\RepeaterField;
use Tinoleaf\Schema\Section;
use Tinoleaf\Schema\SelectField;
use Tinoleaf\Schema\SelectFilter;
use Tinoleaf\Schema\TernaryFilter;
use Tinoleaf\Schema\TextareaField;
use Tinoleaf\Schema\TextColumn;
use Tinoleaf\Schema\TextEntry;
use Tinoleaf\Schema\TextField;
use Tinoleaf\Schema\VnTextFormat;
use Tinoleaf\Tests\Support\JsonSchema;

final class FixtureRoundTripTest extends TestCase
{
    /** @return iterable<string, array{string}> */
    public static function fixtures(): iterable
    {
        $files = glob(JsonSchema::schemaDirectory().'/fixtures/*.json') ?: [];
        sort($files);
        foreach ($files as $file) {
            if (basename($file) === 'vn-validation-vectors.json') {
                continue;
            }
            yield basename($file) => [$file];
        }
    }

    public function test_fixture_directory_contains_full_suite(): void
    {
        $files = glob(JsonSchema::schemaDirectory().'/fixtures/*.json') ?: [];
        $this->assertGreaterThanOrEqual(80, count($files));
    }

    #[DataProvider('fixtures')]
    public function test_every_fixture_decodes_encodes_unchanged_and_passes_json_schema(string $file): void
    {
        $name = basename($file);
        $def = JsonSchema::defOf($name);
        $raw = (string) file_get_contents($file);

        JsonSchema::assert($def, $raw);

        $decoded = Json::decode($def, $raw);
        $encoded = Json::encode($decoded);

        JsonSchema::assert($def, $encoded);
        JsonTreeAssert::assertSameJson($this, $raw, $encoded, $name);

        $viaJsonSerializable = json_encode(
            $decoded,
            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR,
        );
        $this->assertSame($encoded, $viaJsonSerializable, "{$name}: JsonSerializable differs from Json::encode");
    }

    public function test_all_kinds_fixture_covers_every_schema_node_type_and_v1_7_to_v1_13_features(): void
    {
        $schemaPath = JsonSchema::schemaDirectory().'/tinoleaf.schema.json';
        /** @var array{'$defs': array<string, array<string, mixed>>} $doc */
        $doc = json_decode((string) file_get_contents($schemaPath), true, 512, JSON_THROW_ON_ERROR);
        $defs = $doc['$defs'];

        $constDefs = [];
        foreach ($defs as $defName => $def) {
            $typeConst = $def['properties']['type']['const'] ?? null;
            if (is_string($typeConst) && $typeConst !== '') {
                $constDefs[$defName] = $typeConst;
            }
        }

        $schemaTypes = [];
        foreach (['Column' => 'column', 'Filter' => 'filter', 'Field' => 'field', 'Entry' => 'entry', 'Widget' => 'widget', 'CustomPageBlock' => 'custom_page_block'] as $uDef => $prefix) {
            /** @var list<array{'$ref': string}> $branches */
            $branches = $defs[$uDef]['oneOf'];
            foreach ($branches as $branch) {
                $target = substr($branch['$ref'], strlen('#/$defs/'));
                $schemaTypes[$prefix.':'.$constDefs[$target]] = true;
            }
        }
        foreach (['RowAction' => 'action', 'BulkAction' => 'bulk_action'] as $aDef => $prefix) {
            /** @var list<array<string, mixed>> $branches */
            $branches = $defs[$aDef]['oneOf'];
            foreach ($branches as $branch) {
                if (isset($branch['$ref']) && is_string($branch['$ref'])) {
                    $target = substr($branch['$ref'], strlen('#/$defs/'));
                    $schemaTypes[$prefix.':'.$constDefs[$target]] = true;
                } else {
                    /** @var list<string> $enums */
                    $enums = $branch['properties']['type']['enum'];
                    foreach ($enums as $tag) {
                        $schemaTypes[$prefix.':'.$tag] = true;
                    }
                }
            }
        }
        $schemaTypes['section_item:fieldset'] = true;

        $raw = (string) file_get_contents(JsonSchema::schemaDirectory().'/fixtures/page.all-kinds.json');
        $page = Json::decode(Page::class, $raw);

        $gotTypes = [];
        $this->assertNotNull($page->table);
        foreach ($page->table->columns as $col) {
            $gotTypes['column:'.$col->type] = true;
        }
        // Only Rust builds month filters, so they stand in a fixture of their own.
        $extras = Json::decode(Page::class, (string) file_get_contents(JsonSchema::schemaDirectory().'/fixtures/page.row-extras.json'));
        $this->assertNotNull($extras->table);
        foreach ([...$page->table->filters, ...$extras->table->filters] as $flt) {
            $gotTypes['filter:'.$flt->type] = true;
        }
        foreach ($page->table->actions as $act) {
            $tag = $act instanceof BuiltinRowAction ? $act->type->value : $act->type;
            $gotTypes['action:'.$tag] = true;
        }
        foreach ($page->table->bulk_actions as $act) {
            $tag = $act instanceof BuiltinBulkAction ? $act->type->value : $act->type;
            $gotTypes['bulk_action:'.$tag] = true;
        }

        $recordSection = static function (Section $sec) use (&$gotTypes): void {
            foreach ($sec->fields as $fld) {
                $gotTypes['field:'.$fld->type] = true;
            }
            foreach ($sec->items as $item) {
                if ($item instanceof Fieldset) {
                    $gotTypes['section_item:fieldset'] = true;
                    foreach ($item->fields as $fld) {
                        $gotTypes['field:'.$fld->type] = true;
                    }
                } elseif ($item instanceof Field) {
                    $gotTypes['field:'.$item->type] = true;
                }
            }
        };

        $this->assertNotNull($page->form);
        foreach ($page->form->sections as $sec) {
            $recordSection($sec);
        }
        $this->assertNotEmpty($page->form->tabs);
        foreach ($page->form->tabs as $tab) {
            foreach ($tab->sections as $sec) {
                $recordSection($sec);
            }
        }

        $this->assertNotNull($page->infolist);
        foreach ($page->infolist->sections as $sec) {
            foreach ($sec->entries as $ent) {
                $gotTypes['entry:'.$ent->type] = true;
            }
        }
        foreach ($page->widgets as $w) {
            $gotTypes['widget:'.$w->type] = true;
        }
        foreach ($page->blocks as $blk) {
            $gotTypes['custom_page_block:'.$blk->type] = true;
        }

        ksort($schemaTypes);
        ksort($gotTypes);
        $this->assertSame(array_keys($schemaTypes), array_keys($gotTypes));

        $this->assertNotNull($page->table->csv_export);
        $this->assertNotNull($page->table->csv_import);
        $this->assertTrue($page->table->reorderable);
        $this->assertNotNull($page->table->empty_state?->action);
        $this->assertNotNull($page->global_search);
        $this->assertGreaterThanOrEqual(2, count($page->panels));
        $this->assertNotNull($page->notifications);
        $this->assertNotNull($page->cluster);
        $this->assertTrue($page->panel->compact_topbar);
        $this->assertNotNull($page->panel->context_picker);
        $this->assertSame('#134e4a', $page->panel->brand->chrome_color);
        $this->assertTrue($page->panel->brand->login_scene);
        $this->assertNotNull($page->panel->brand->login_hero);

        $relKinds = array_map(static fn ($r): RelationKind => $r->kind, $page->relations);
        $this->assertContains(RelationKind::HasMany, $relKinds);
        $this->assertContains(RelationKind::BelongsToMany, $relKinds);

        $this->assertTrue(array_any($page->table->columns, static fn ($c): bool => $c instanceof TextColumn && $c->limit !== null && $c->link !== null));
        $this->assertTrue(array_any($page->table->columns, static fn ($c): bool => $c instanceof MoneyColumn && $c->editable !== null && $c->summaries !== []));
        $this->assertTrue(array_any($page->table->columns, static fn ($c): bool => $c instanceof NumberColumn && $c->summaries !== []));
        $this->assertNotEmpty($page->table->tabs);
        $this->assertSame('all', $page->table->default_tab);
        $this->assertTrue($page->table->saved_views?->can_share);
        $this->assertTrue(array_any($page->table->filters, static fn ($f): bool => $f instanceof SelectFilter && $f->default !== null));
        $this->assertTrue(array_any($page->table->filters, static fn ($f): bool => $f instanceof TernaryFilter && $f->default === false));
        $this->assertTrue(array_any($page->table->actions, static fn ($a): bool => $a instanceof CustomAction && $a->link && $a->new_tab));
        $this->assertTrue(array_any($page->actions, static fn (CustomAction $a): bool => $a->link && $a->url !== null));
        $this->assertTrue(array_any($page->infolist->sections[0]->entries, static fn ($e): bool => $e instanceof TextEntry && $e->link !== null));

        $allFields = array_merge(...array_map(static fn (Section $s): array => $s->fields, $page->form->sections));
        $this->assertTrue(array_any($allFields, static fn (Field $f): bool => $f instanceof SelectField && $f->options_from_server && $f->depends_on !== []));
        $this->assertTrue(array_any($allFields, static fn (Field $f): bool => $f instanceof MultiSelectField && $f->options_from_server && $f->depends_on !== []));
        $this->assertTrue(array_any($allFields, static fn (Field $f): bool => ($f instanceof TextareaField || $f instanceof JsonField) && $f->disabled_when !== null));
        $this->assertTrue(array_any($allFields, static fn (Field $f): bool => $f instanceof RepeaterField && array_any($f->fields, static fn (Field $sub): bool => $sub instanceof RepeaterField && $sub->visible_when !== null)));

        // v1.19 coverage in page.all-kinds.json (P12 + P13).
        $this->assertTrue(array_any($page->table->columns, static fn ($c): bool => $c instanceof TextColumn && $c->masked));
        $this->assertTrue(array_any($page->table->columns, static fn ($c): bool => $c instanceof MoneyColumn && $c->in_words));
        $this->assertTrue(array_any($page->table->columns, static fn ($c): bool => $c instanceof DateColumn && $c->lunar));
        $this->assertTrue($page->table->csv_export->can_export_unmasked);
        $this->assertTrue(array_any($allFields, static fn (Field $f): bool => $f instanceof TextField && $f->vn_format === VnTextFormat::Phone && $f->phone_e164));
        $this->assertTrue(array_any($allFields, static fn (Field $f): bool => $f instanceof MoneyField && $f->in_words));
        $this->assertTrue(array_any($allFields, static fn (Field $f): bool => $f instanceof DateField && $f->lunar));
        $this->assertTrue(array_any($allFields, static fn (Field $f): bool => $f instanceof DatetimeField && $f->lunar));
        $this->assertTrue(array_any($page->infolist->sections[0]->entries, static fn ($e): bool => $e instanceof MoneyEntry && $e->in_words));
        $this->assertTrue(array_any($page->infolist->sections[0]->entries, static fn ($e): bool => $e instanceof DateEntry && $e->lunar));
        $this->assertTrue(array_any($page->widgets, static fn ($w): bool => $w instanceof ChartWidget && $w->variant === ChartVariant::Donut && $w->table_view && $w->csv_download));

        // v1.20 coverage in page.all-kinds.json (P11 + P14 + P15).
        $this->assertTrue($page->table->quick_view);
        $this->assertNotNull($page->list_kpis);
        $this->assertNotEmpty($page->list_kpis->items);
        $this->assertNotEmpty($page->list_kpis->charts);
        $this->assertTrue($page->form->create_another);
        $this->assertTrue($page->form->no_unsaved_warning);
        $this->assertTrue($page->form->no_floating_save_bar);
        $this->assertTrue(array_any($allFields, static fn (Field $f): bool => $f instanceof TextField && $f->no_character_count));
        $this->assertTrue(array_any($allFields, static fn (Field $f): bool => $f instanceof TextareaField && $f->no_character_count));
        $this->assertTrue(array_any($allFields, static fn (Field $f): bool => $f instanceof SelectField && $f->keep_on_create_another));
        $this->assertTrue(array_any(
            $allFields,
            static fn (Field $f): bool => $f instanceof RadioField
                && $f->buttons
                && $f->keep_on_create_another
                && array_any($f->options, static fn ($opt): bool => $opt->icon !== null && $opt->color !== null),
        ));
        $this->assertTrue(array_any($allFields, static fn (Field $f): bool => $f instanceof FileUploadField && $f->no_constraints_hint));
    }
}
