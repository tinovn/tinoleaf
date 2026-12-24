<?php

declare(strict_types=1);

namespace Tinoleaf\Relations;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Log;
use Tinoleaf\Contracts\RecordPageExtrasContract;
use Tinoleaf\Database\RecordScope;
use Tinoleaf\Forms\Form;
use Tinoleaf\Panel;
use Tinoleaf\Resource;
use Tinoleaf\Schema\CustomAction;
use Tinoleaf\Schema\EmptyStateAction;
use Tinoleaf\Schema\RelationCan;
use Tinoleaf\Schema\RelationKind;
use Tinoleaf\Schema\RelationManager as SchemaRelationManager;
use Tinoleaf\Support\UrlRule;
use Tinoleaf\Tables\Table;

/**
 * Builds `Page.actions` and `Page.relations` on record `edit` and `view` pages (`GET _schema?page=...`).
 */
final class RecordPageExtras implements RecordPageExtrasContract
{
    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @return list<CustomAction>
     */
    public function pageActions(
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        Model $record,
    ): array {
        $out = [];
        $slug = $resourceClass::slug();
        /** @var array<string, bool> $warnedActions */
        $warnedActions = [];

        // Of a record in the trash only the links: an action that runs takes only records outside it.
        $trashed = RecordScope::isTrashed($resourceClass, $record);

        foreach ($resourceClass::headerActions() as $action) {
            if ($trashed && ! $action->isLink()) {
                continue;
            }

            $canRun = $action->getCanRun();
            if ($canRun === null || ! RecordScope::evalAbility($canRun, $user, $record)) {
                continue;
            }

            if ($action->isLink()) {
                $rawUrl = $action->resolveRawUrl($record);
                if ($rawUrl === null || $rawUrl === '') {
                    continue;
                }

                if (! UrlRule::isSafeRelative($rawUrl)) {
                    $actionName = $action->getName();
                    if (! isset($warnedActions[$actionName])) {
                        $warnedActions[$actionName] = true;
                        Log::warning('tinoleaf: ignored unsafe action URL', [
                            'panel' => $panel->getId(),
                            'resource' => $slug,
                            'action' => $actionName,
                            'url' => $rawUrl,
                        ]);
                    }

                    continue;
                }

                $out[] = $action->toSchema($rawUrl);

                continue;
            }

            $out[] = $action->toSchema();
        }

        return $out;
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @return list<SchemaRelationManager>
     */
    public function pageRelations(
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        Model $record,
        bool $canUpdateParent,
        bool $onView,
    ): array {
        $out = [];
        $panelResources = $panel->getResources();
        $parentSlug = $resourceClass::slug();
        /** @var array<string, bool> $warnedRelations */
        $warnedRelations = [];

        foreach ($resourceClass::relations() as $rel) {
            if (! $onView && $rel->isHiddenOnEdit()) {
                continue;
            }

            $childClass = $rel->getChildResourceClass();
            if (! in_array($childClass, $panelResources, true) || ! is_subclass_of($childClass, Resource::class)) {
                continue;
            }

            if (! $childClass::canViewAny($user)) {
                continue;
            }

            $writes = $canUpdateParent && (! $onView || $rel->isAllowedOnView());
            $relFormSchema = null;

            if ($rel->getKind() === RelationKind::BelongsToMany) {
                $relCan = new RelationCan(create: false, attach: $writes, detach: $writes);
            } else {
                $hasRelForm = false;
                if ($rel instanceof HasManyRelation) {
                    $formBuilder = $rel->getFormBuilder();
                    if ($formBuilder !== null) {
                        $builtForm = ($formBuilder)(Form::make());
                        if ($builtForm instanceof Form && ! $builtForm->isEmpty()) {
                            $relFormSchema = $builtForm->toSchema();
                            $hasRelForm = true;
                        }
                    }
                }

                $canChildCreate = $writes && $hasRelForm && $childClass::canCreate($user);
                $relCan = new RelationCan(create: $canChildCreate, attach: false, detach: false);
            }

            $relTable = $rel->buildTable($childClass::table(Table::make()));
            if (! $writes && ($relTable->isReorderable() || $relTable->getBeforeReorder() !== null)) {
                $relTable = (clone $relTable)->withoutReorderable();
            }

            $overrideEmptyAction = $rel->hasEmptyAction();
            $emptyActionOverride = null;
            if ($overrideEmptyAction && $relTable->hasEmptyState()) {
                $rawEmptyUrl = $rel->resolveEmptyActionRawUrl($record);
                if ($rawEmptyUrl !== null && $rawEmptyUrl !== '') {
                    $emptyLabel = $rel->getEmptyActionLabel();
                    if ($emptyLabel !== null && UrlRule::isSafeRelative($rawEmptyUrl)) {
                        $emptyActionOverride = new EmptyStateAction(
                            label: $emptyLabel,
                            url: $rawEmptyUrl,
                        );
                    } else {
                        $relName = $rel->getName();
                        if (! isset($warnedRelations[$relName])) {
                            $warnedRelations[$relName] = true;
                            Log::warning('tinoleaf: ignored unsafe relation empty-state action URL', [
                                'panel' => $panel->getId(),
                                'resource' => $parentSlug,
                                'relation' => $relName,
                                'url' => $rawEmptyUrl,
                            ]);
                        }
                    }
                }
            }

            $out[] = new SchemaRelationManager(
                name: $rel->getName(),
                kind: $rel->getKind(),
                title: $rel->getTitle($childClass::pluralLabel()),
                resource: $childClass::schemaMeta(),
                can: $relCan,
                table: $relTable->toSchema(
                    emptyActionOverride: $emptyActionOverride,
                    overrideEmptyAction: $overrideEmptyAction,
                    panel: $panel,
                    user: $user,
                    ownerModelClass: $childClass::modelClass(),
                ),
                icon: $rel->getIcon($childClass::icon()),
                form: $relFormSchema,
            );
        }

        return $out;
    }
}
