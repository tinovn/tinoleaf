<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Unit;

use Closure;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use InvalidArgumentException;
use Tinoleaf\Check\PanelChecker;
use Tinoleaf\Exceptions\PanelConfigurationException;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Pages\CustomPage;
use Tinoleaf\Pages\PageTable;
use Tinoleaf\Panel;
use Tinoleaf\Relations\HasManyRelation;
use Tinoleaf\Relations\RelationManager;
use Tinoleaf\Resource;
use Tinoleaf\Support\VnRules;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Filters\AdvancedFilterField;
use Tinoleaf\Tables\Filters\SelectFilter;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;
use Tinoleaf\Widgets\TableWidget;

final class VnRulesTest extends TestCase
{
    public function test_shared_vn_validation_vectors_match_contract(): void
    {
        $raw = file_get_contents(JsonSchema::schemaDirectory().'/fixtures/vn-validation-vectors.json');
        $this->assertNotFalse($raw);

        /** @var array<string, mixed> $fixture */
        $fixture = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);

        /** @var list<array<string, mixed>> $taxCases */
        $taxCases = $fixture['tax_code'];
        $this->assertGreaterThanOrEqual(15, count($taxCases));
        foreach ($taxCases as $i => $tc) {
            $name = (string) $tc['name'];
            $rawInput = (string) $tc['raw'];
            $allowPersonal = (bool) $tc['allow_personal_id'];
            $valid = (bool) $tc['valid'];
            $normalized = isset($tc['normalized']) && is_string($tc['normalized']) ? $tc['normalized'] : null;

            if ($valid) {
                $this->assertSame($normalized, VnRules::validateTaxCode($rawInput, $allowPersonal), "tax_code[{$i}] ({$name})");
            } else {
                $this->assertThrowsInvalid(static fn (): string => VnRules::validateTaxCode($rawInput, $allowPersonal), "tax_code[{$i}] ({$name})");
            }
        }

        /** @var list<array<string, mixed>> $idCases */
        $idCases = $fixture['id_card'];
        $this->assertGreaterThanOrEqual(15, count($idCases));
        foreach ($idCases as $i => $tc) {
            $name = (string) $tc['name'];
            $rawInput = (string) $tc['raw'];
            $valid = (bool) $tc['valid'];
            $normalized = isset($tc['normalized']) && is_string($tc['normalized']) ? $tc['normalized'] : null;

            if ($valid) {
                $this->assertSame($normalized, VnRules::validateIdCard($rawInput), "id_card[{$i}] ({$name})");
            } else {
                $this->assertThrowsInvalid(static fn (): string => VnRules::validateIdCard($rawInput), "id_card[{$i}] ({$name})");
            }
        }

        /** @var list<array<string, mixed>> $phoneCases */
        $phoneCases = $fixture['phone'];
        $this->assertGreaterThanOrEqual(20, count($phoneCases));
        foreach ($phoneCases as $i => $tc) {
            $name = (string) $tc['name'];
            $rawInput = (string) $tc['raw'];
            $allowLandline = (bool) $tc['allow_landline'];
            $e164 = (bool) $tc['e164'];
            $valid = (bool) $tc['valid'];
            $normalized = isset($tc['normalized']) && is_string($tc['normalized']) ? $tc['normalized'] : null;

            if ($valid) {
                $this->assertSame($normalized, VnRules::validatePhone($rawInput, $allowLandline, $e164), "phone[{$i}] ({$name})");
            } else {
                $this->assertThrowsInvalid(static fn (): string => VnRules::validatePhone($rawInput, $allowLandline, $e164), "phone[{$i}] ({$name})");
            }
        }

        /** @var list<array{name: string, raw: string, masked: string}> $maskIdCases */
        $maskIdCases = $fixture['mask_vn_id'];
        foreach ($maskIdCases as $i => $tc) {
            $this->assertSame($tc['masked'], VnRules::maskVnId($tc['raw']), "mask_vn_id[{$i}] ({$tc['name']})");
        }

        /** @var list<array{name: string, raw: string, masked: string}> $maskPhoneCases */
        $maskPhoneCases = $fixture['mask_vn_phone'];
        foreach ($maskPhoneCases as $i => $tc) {
            $this->assertSame($tc['masked'], VnRules::maskVnPhone($tc['raw']), "mask_vn_phone[{$i}] ({$tc['name']})");
        }

        /** @var list<array{name: string, raw: string, keep_start: int, keep_end: int, masked: string}> $maskCases */
        $maskCases = $fixture['mask'];
        foreach ($maskCases as $i => $tc) {
            $this->assertSame(
                $tc['masked'],
                VnRules::maskText($tc['raw'], (int) $tc['keep_start'], (int) $tc['keep_end']),
                "mask[{$i}] ({$tc['name']})",
            );
        }
    }

    public function test_panel_checker_enforces_mask_and_vn_format_rules(): void
    {
        $baseReset = static function (): void {
            VnCheckCustomerResource::$configureTable = null;
            VnCheckCustomerResource::$configureForm = null;
            VnCheckCustomerResource::$globalSearch = ['name'];
            VnCheckGroupResource::$configureRelations = null;
        };

        // 1. Positive baseline: maskVnPhone + searchable AND maskVnId + auto advancedFilters(true) succeeds,
        //    and auto advanced_filters skips maskVnId() column automatically.
        $baseReset();
        VnCheckCustomerResource::$configureTable = static fn (Table $t): Table => $t
            ->columns([
                TextColumn::make('name')->searchable()->sortable(),
                TextColumn::make('phone')->mono()->maskVnPhone()->searchable(),
                TextColumn::make('id_card')->mono()->maskVnId(),
            ])
            ->advancedFilters(true);
        $panel = Panel::make('admin')
            ->access(static fn (Authenticatable $u): bool => true)
            ->resource(VnCheckCustomerResource::class);
        PanelChecker::check($panel);

        $tableSchema = VnCheckCustomerResource::table(Table::make())->toSchema();
        $advNames = array_map(static fn ($f): string => $f->name, $tableSchema->advanced_filters);
        $this->assertContains('name', $advNames);
        $this->assertContains('phone', $advNames);
        $this->assertNotContains('id_card', $advNames);

        // 2. Rejections on resource table, form, global search, widget, custom page, and relation manager.
        $badCases = [
            'phone_e164_without_phone' => static function () use ($baseReset): Panel {
                $baseReset();
                VnCheckCustomerResource::$configureForm = static fn (Form $f): Form => $f
                    ->field(TextInput::make('name'))
                    ->field(TextInput::make('phone')->vnPhoneE164());

                return Panel::make('admin')
                    ->access(static fn (Authenticatable $u): bool => true)
                    ->resource(VnCheckCustomerResource::class);
            },
            'mask_vn_phone_copyable' => static function () use ($baseReset): Panel {
                $baseReset();
                VnCheckCustomerResource::$configureTable = static fn (Table $t): Table => $t
                    ->column(TextColumn::make('phone')->maskVnPhone()->copyable());

                return Panel::make('admin')
                    ->access(static fn (Authenticatable $u): bool => true)
                    ->resource(VnCheckCustomerResource::class);
            },
            'mask_vn_phone_editable' => static function () use ($baseReset): Panel {
                $baseReset();
                VnCheckCustomerResource::$configureTable = static fn (Table $t): Table => $t
                    ->column(TextColumn::make('phone')->maskVnPhone()->editable());

                return Panel::make('admin')
                    ->access(static fn (Authenticatable $u): bool => true)
                    ->resource(VnCheckCustomerResource::class);
            },
            'mask_custom_editable' => static function () use ($baseReset): Panel {
                $baseReset();
                VnCheckCustomerResource::$configureTable = static fn (Table $t): Table => $t
                    ->column(TextColumn::make('phone')->mask(2, 4)->editable());

                return Panel::make('admin')
                    ->access(static fn (Authenticatable $u): bool => true)
                    ->resource(VnCheckCustomerResource::class);
            },
            'mask_vn_id_searchable' => static function () use ($baseReset): Panel {
                $baseReset();
                VnCheckCustomerResource::$configureTable = static fn (Table $t): Table => $t
                    ->column(TextColumn::make('id_card')->maskVnId()->searchable());

                return Panel::make('admin')
                    ->access(static fn (Authenticatable $u): bool => true)
                    ->resource(VnCheckCustomerResource::class);
            },
            'mask_vn_id_sortable' => static function () use ($baseReset): Panel {
                $baseReset();
                VnCheckCustomerResource::$configureTable = static fn (Table $t): Table => $t
                    ->column(TextColumn::make('id_card')->maskVnId()->sortable());

                return Panel::make('admin')
                    ->access(static fn (Authenticatable $u): bool => true)
                    ->resource(VnCheckCustomerResource::class);
            },
            'mask_vn_id_default_sort' => static function () use ($baseReset): Panel {
                $baseReset();
                VnCheckCustomerResource::$configureTable = static fn (Table $t): Table => $t
                    ->column(TextColumn::make('id_card')->maskVnId())
                    ->defaultSort('id_card');

                return Panel::make('admin')
                    ->access(static fn (Authenticatable $u): bool => true)
                    ->resource(VnCheckCustomerResource::class);
            },
            'mask_vn_id_filter' => static function () use ($baseReset): Panel {
                $baseReset();
                VnCheckCustomerResource::$configureTable = static fn (Table $t): Table => $t
                    ->column(TextColumn::make('id_card')->maskVnId())
                    ->filter(SelectFilter::make('id_card')->option('079201001234', 'A'));

                return Panel::make('admin')
                    ->access(static fn (Authenticatable $u): bool => true)
                    ->resource(VnCheckCustomerResource::class);
            },
            'mask_vn_id_explicit_advanced_filter' => static function () use ($baseReset): Panel {
                $baseReset();
                VnCheckCustomerResource::$configureTable = static fn (Table $t): Table => $t
                    ->column(TextColumn::make('id_card')->maskVnId())
                    ->advancedFilterField(AdvancedFilterField::text('id_card'));

                return Panel::make('admin')
                    ->access(static fn (Authenticatable $u): bool => true)
                    ->resource(VnCheckCustomerResource::class);
            },
            'vn_id_card_in_global_search' => static function () use ($baseReset): Panel {
                $baseReset();
                VnCheckCustomerResource::$globalSearch = ['name', 'citizen_no'];
                VnCheckCustomerResource::$configureForm = static fn (Form $f): Form => $f
                    ->field(TextInput::make('name'))
                    ->field(TextInput::make('citizen_no')->vnIdCard());

                return Panel::make('admin')
                    ->access(static fn (Authenticatable $u): bool => true)
                    ->resource(VnCheckCustomerResource::class);
            },
            'widget_mask_vn_id_sortable' => static function () use ($baseReset): Panel {
                $baseReset();

                return Panel::make('admin')
                    ->access(static fn (Authenticatable $u): bool => true)
                    ->resource(VnCheckCustomerResource::class)
                    ->widget(
                        TableWidget::make('recent-customers', VnCheckCustomerResource::class, 5)
                            ->column(TextColumn::make('id_card')->maskVnId()->sortable()),
                    );
            },
            'custom_page_mask_vn_id_searchable' => static function () use ($baseReset): Panel {
                $baseReset();
                $cp = CustomPage::make('ops', 'Vận hành')
                    ->canAccess(static fn (Authenticatable $u): bool => true)
                    ->table(
                        PageTable::make('cust-list', 'Khách hàng', VnCheckCustomerResource::class)
                            ->table(static fn (Table $t): Table => $t
                                ->column(TextColumn::make('id_card')->maskVnId()->searchable())),
                    );

                return Panel::make('admin')
                    ->access(static fn (Authenticatable $u): bool => true)
                    ->resource(VnCheckCustomerResource::class)
                    ->customPage($cp);
            },
            'relation_mask_vn_id_sortable' => static function () use ($baseReset): Panel {
                $baseReset();
                VnCheckGroupResource::$configureRelations = static fn (): array => [
                    HasManyRelation::make('customers', VnCheckCustomerResource::class, 'group_id')
                        ->table(static fn (Table $t): Table => $t
                            ->column(TextColumn::make('id_card')->maskVnId()->sortable())),
                ];

                return Panel::make('admin')
                    ->access(static fn (Authenticatable $u): bool => true)
                    ->resource(VnCheckGroupResource::class)
                    ->resource(VnCheckCustomerResource::class);
            },
        ];

        foreach ($badCases as $label => $factory) {
            try {
                PanelChecker::check($factory());
                $this->fail("Expected PanelConfigurationException for case `{$label}`");
            } catch (PanelConfigurationException) {
                $this->addToAssertionCount(1);
            }
        }

        $baseReset();
    }

    private function assertThrowsInvalid(Closure $fn, string $label): void
    {
        try {
            $got = $fn();
            $this->fail("Expected InvalidArgumentException for {$label}, got `{$got}`");
        } catch (InvalidArgumentException) {
            $this->addToAssertionCount(1);
        }
    }
}

final class VnCheckCustomerModel extends Model
{
    protected $table = 'vn_check_customers';

    protected $guarded = [];
}

final class VnCheckGroupModel extends Model
{
    protected $table = 'vn_check_groups';

    protected $guarded = [];
}

final class VnCheckOpenPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return true;
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return true;
    }

    public function create(Authenticatable $user): bool
    {
        return true;
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        return true;
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return true;
    }
}

final class VnCheckCustomerResource extends Resource
{
    protected static string $model = VnCheckCustomerModel::class;

    protected static ?string $policy = VnCheckOpenPolicy::class;

    protected static ?string $slug = 'customers';

    public static ?Closure $configureTable = null;

    public static ?Closure $configureForm = null;

    /** @var list<string> */
    public static array $globalSearch = ['name'];

    /** @return Builder<Model> */
    public static function query(Authenticatable $user): Builder
    {
        return VnCheckCustomerModel::query();
    }

    /** @return list<string> */
    public static function globallySearchableColumns(): array
    {
        return self::$globalSearch;
    }

    public static function table(Table $table): Table
    {
        if (self::$configureTable !== null) {
            return (self::$configureTable)($table);
        }

        return $table
            ->column(TextColumn::make('name')->searchable())
            ->column(TextColumn::make('phone')->mono()->maskVnPhone())
            ->column(TextColumn::make('id_card')->mono()->maskVnId());
    }

    public static function form(Form $form): Form
    {
        if (self::$configureForm !== null) {
            return (self::$configureForm)($form);
        }

        return $form
            ->field(TextInput::make('name')->required())
            ->field(TextInput::make('phone')->vnPhone())
            ->field(TextInput::make('id_card')->vnIdCard())
            ->field(TextInput::make('tax_code')->vnTaxCode());
    }
}

final class VnCheckGroupResource extends Resource
{
    protected static string $model = VnCheckGroupModel::class;

    protected static ?string $policy = VnCheckOpenPolicy::class;

    protected static ?string $slug = 'groups';

    public static ?Closure $configureRelations = null;

    /** @return Builder<Model> */
    public static function query(Authenticatable $user): Builder
    {
        return VnCheckGroupModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name'));
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->entry(TextEntry::make('name'));
    }

    /** @return list<RelationManager> */
    public static function relations(): array
    {
        if (self::$configureRelations !== null) {
            return (self::$configureRelations)();
        }

        return [];
    }
}
