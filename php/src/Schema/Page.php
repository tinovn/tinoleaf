<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;
use Tinoleaf\Schema\Attributes\OneOf;

/** Response of GET {path}/_schema?page=<page id> ($defs/Page). */
final readonly class Page implements JsonSerializable
{
    use SerializesToSchemaJson;

    /**
     * @param  list<NavGroup>  $navigation
     * @param  list<CustomAction>  $actions
     * @param  list<Widget>  $widgets
     * @param  list<RelationManager>  $relations
     * @param  list<PanelLink>  $panels
     * @param  list<CustomPageBlock>  $blocks
     * @param  list<AppSection>  $app_sections
     */
    public function __construct(
        public int $schema,
        public PanelInfo $panel,
        #[ListOf(NavGroup::class)]
        public array $navigation,
        public PageMeta $page,
        public ?Table $table = null,
        public ?Form $form = null,
        public ?Infolist $infolist = null,
        #[ListOf(CustomAction::class)]
        public array $actions = [],
        #[OneOf(Widget::class)]
        public array $widgets = [],
        #[ListOf(RelationManager::class)]
        public array $relations = [],
        public ?GlobalSearchConfig $global_search = null,
        #[ListOf(PanelLink::class)]
        public array $panels = [],
        public ?NotificationsConfig $notifications = null,
        public ?ProfileCapabilities $profile = null,
        public ?ClusterNav $cluster = null,
        public ?string $description = null,
        #[OneOf(CustomPageBlock::class)]
        public array $blocks = [],
        public ?DashboardPeriodSpec $period = null,
        public ?ListKpisSpec $list_kpis = null,
        public ?string $redirect = null,
        /** Components of the application among the relations of a view page (schema/v1 1.23). */
        #[ListOf(AppSection::class)]
        public array $app_sections = [],
        /** The server answers `_relation-counts` (schema/v1 1.23); only the Rust version does. */
        public bool $relation_counts = false,
    ) {}
}
