<?php

declare(strict_types=1);

namespace Tinoleaf;

use Illuminate\Auth\Access\Response as AccessResponse;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use ReflectionMethod;
use ReflectionProperty;
use Tinoleaf\Actions\Action;
use Tinoleaf\Forms\Form;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Relations\RelationManager;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\ResourceMeta;
use Tinoleaf\Tables\Table;
use Tinoleaf\Widgets\ListKpis;

/**
 * Base declaration for an Eloquent model's admin resource: row scope, deny-by-default policy bindings,
 * builders, validation rules, and persistence hooks.
 */
abstract class Resource
{
    /** @var class-string<Model> */
    protected static string $model;

    protected static ?string $slug = null;

    protected static Icon $icon = Icon::Cube;

    protected static string $label = '';

    protected static string $pluralLabel = '';

    protected static bool $hiddenInNavigation = false;

    protected static bool $conflictCheck = false;

    protected static bool $createAnother = false;

    /** @var class-string|null */
    protected static ?string $policy = null;

    /**
     * Row scope visible to `$user` — required on every resource.
     *
     * @return Builder<Model>
     */
    abstract public static function query(Authenticatable $user): Builder;

    public static function table(Table $table): Table
    {
        return $table;
    }

    public static function form(Form $form): Form
    {
        return $form;
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist;
    }

    /**
     * Laravel Validator rules for create (`$record === null`) and update (`$record !== null`).
     *
     * @return array<string, mixed>
     */
    public static function rules(?Model $record = null): array
    {
        return [];
    }

    /** @return array<string, mixed> */
    public static function createRules(): array
    {
        return static::rules(null);
    }

    /**
     * Prepends `'sometimes'` to each top-level field rule from `rules($record)` for partial `PATCH` updates.
     *
     * @return array<string, mixed>
     */
    public static function updateRules(Model $record): array
    {
        $rules = [];
        foreach (static::rules($record) as $field => $ruleSet) {
            if (str_contains($field, '.')) {
                $rules[$field] = $ruleSet;

                continue;
            }

            if (is_string($ruleSet)) {
                $parts = $ruleSet !== '' ? explode('|', $ruleSet) : [];
            } elseif (is_array($ruleSet)) {
                $parts = array_values($ruleSet);
            } else {
                $parts = [$ruleSet];
            }

            if (! in_array('sometimes', $parts, true)) {
                array_unshift($parts, 'sometimes');
            }

            $rules[$field] = $parts;
        }

        return $rules;
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public static function mutateFormDataBeforeCreate(array $data, Authenticatable $user): array
    {
        return $data;
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public static function mutateFormDataBeforeSave(Model $record, array $data, Authenticatable $user): array
    {
        return $data;
    }

    /** @param  array<string, mixed>  $data */
    public static function createRecord(array $data, Authenticatable $user): Model
    {
        $modelClass = static::$model;
        /** @var Model $record */
        $record = new $modelClass;
        $record->forceFill($data);
        $record->save();

        return $record;
    }

    /** @param  array<string, mixed>  $data */
    public static function updateRecord(Model $record, array $data, Authenticatable $user): Model
    {
        $record->forceFill($data);
        $record->save();

        return $record;
    }

    public static function deleteRecord(Model $record, Authenticatable $user): void
    {
        $record->delete();
    }

    /** @return list<Action> */
    public static function headerActions(): array
    {
        return [];
    }

    /** @return list<RelationManager> */
    public static function relations(): array
    {
        return [];
    }

    public static function navigationBadge(Authenticatable $user): ?int
    {
        return null;
    }

    /**
     * Fixed business KPI strip and optional collapsed detail charts shown above the list table (`schema/v1` 1.20).
     * Must query through `static::query($ctx->user)` so tenant/branch scoping is always enforced.
     */
    public static function listKpis(): ?ListKpis
    {
        return null;
    }

    /** @return list<string> */
    public static function globallySearchableColumns(): array
    {
        return [];
    }

    public static function globalSearchSubtitle(Model $record): ?string
    {
        return null;
    }

    public static function softDeleteColumn(): ?string
    {
        $modelClass = self::configuredModelClass();
        if ($modelClass === null || ! class_exists($modelClass)) {
            return null;
        }

        if (! in_array(SoftDeletes::class, class_uses_recursive($modelClass), true)) {
            return null;
        }

        $instance = new $modelClass;

        return method_exists($instance, 'getDeletedAtColumn')
            ? (string) $instance->getDeletedAtColumn()
            : 'deleted_at';
    }

    /** @return class-string<Model>|'' */
    public static function modelClass(): string
    {
        return self::configuredModelClass() ?? '';
    }

    public static function slug(): string
    {
        if (static::$slug !== null) {
            return static::$slug;
        }

        $modelClass = self::configuredModelClass();
        $base = $modelClass !== null ? class_basename($modelClass) : class_basename(static::class);

        return Str::kebab(Str::pluralStudly($base));
    }

    public static function icon(): Icon
    {
        return static::$icon;
    }

    public static function label(): string
    {
        if (static::$label !== '') {
            return static::$label;
        }

        $modelClass = self::configuredModelClass();
        $base = $modelClass !== null ? class_basename($modelClass) : class_basename(static::class);

        return Str::lower(Str::headline($base));
    }

    public static function pluralLabel(): string
    {
        if (static::$pluralLabel !== '') {
            return static::$pluralLabel;
        }

        $modelClass = self::configuredModelClass();
        $base = $modelClass !== null ? class_basename($modelClass) : class_basename(static::class);

        return Str::headline(Str::pluralStudly($base));
    }

    public static function isHiddenInNavigation(): bool
    {
        return static::$hiddenInNavigation;
    }

    public static function conflictCheck(): bool
    {
        return static::$conflictCheck;
    }

    public static function hasCreateAnother(): bool
    {
        return static::$createAnother;
    }

    /** @return class-string|null */
    public static function policyClass(): ?string
    {
        return static::$policy;
    }

    public static function schemaMeta(): ResourceMeta
    {
        return new ResourceMeta(
            slug: static::slug(),
            label: static::pluralLabel(),
            singular_label: static::label(),
        );
    }

    /**
     * Resolves the policy instance governing this resource: `static::$policy` when explicitly declared,
     * else `Gate::getPolicyFor(static::$model)`. Returns null when none exists.
     */
    public static function resolvePolicy(): ?object
    {
        if (static::$policy !== null) {
            if (! class_exists(static::$policy)) {
                return null;
            }

            return app(static::$policy);
        }

        $modelClass = self::configuredModelClass();
        if ($modelClass === null || ! class_exists($modelClass)) {
            return null;
        }

        $policy = Gate::getPolicyFor($modelClass);
        if (is_string($policy) && class_exists($policy)) {
            return app($policy);
        }

        return is_object($policy) ? $policy : null;
    }

    /**
     * Deny-by-default policy evaluation: missing policy class or missing public policy method returns false.
     * Respects `before($user, $ability)` on the resolved policy class when the target ability method exists.
     */
    public static function authorize(Authenticatable $user, string $ability, ?Model $record = null): bool
    {
        $policy = static::resolvePolicy();
        if ($policy === null || ! self::hasPublicMethod($policy, $ability)) {
            return false;
        }

        if (self::hasPublicMethod($policy, 'before')) {
            $before = $policy->before($user, $ability);
            if ($before instanceof AccessResponse) {
                return $before->allowed();
            }
            if (is_bool($before)) {
                return $before;
            }
        }

        $result = $record !== null
            ? $policy->{$ability}($user, $record)
            : $policy->{$ability}($user);

        if ($result instanceof AccessResponse) {
            return $result->allowed();
        }

        return $result === true;
    }

    public static function canViewAny(Authenticatable $user): bool
    {
        return static::authorize($user, 'viewAny');
    }

    public static function canView(Authenticatable $user, Model $record): bool
    {
        return static::authorize($user, 'view', $record);
    }

    public static function canCreate(Authenticatable $user): bool
    {
        return static::authorize($user, 'create');
    }

    public static function canUpdate(Authenticatable $user, Model $record): bool
    {
        return static::authorize($user, 'update', $record);
    }

    public static function canDelete(Authenticatable $user, Model $record): bool
    {
        return static::authorize($user, 'delete', $record);
    }

    public static function canRestore(Authenticatable $user, Model $record): bool
    {
        return static::softDeleteColumn() !== null && static::authorize($user, 'restore', $record);
    }

    public static function canForceDelete(Authenticatable $user, Model $record): bool
    {
        return static::softDeleteColumn() !== null && static::authorize($user, 'forceDelete', $record);
    }

    /** @return ?class-string<Model> */
    private static function configuredModelClass(): ?string
    {
        $prop = new ReflectionProperty(static::class, 'model');
        if (! $prop->isInitialized()) {
            return null;
        }

        /** @var mixed $value */
        $value = $prop->getValue();

        return is_string($value) && $value !== '' ? $value : null;
    }

    private static function hasPublicMethod(object $target, string $method): bool
    {
        if (! method_exists($target, $method)) {
            return false;
        }

        return (new ReflectionMethod($target, $method))->isPublic();
    }
}
