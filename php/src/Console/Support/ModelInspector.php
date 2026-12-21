<?php

declare(strict_types=1);

namespace Tinoleaf\Console\Support;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Facades\Schema;
use InvalidArgumentException;
use ReflectionClass;
use ReflectionMethod;
use ReflectionNamedType;
use RuntimeException;
use Throwable;

/**
 * Inspects an Eloquent model via ReflectionClass ($casts/casts(), $hidden, SoftDeletes, BelongsTo methods)
 * combined with Schema::getColumns($table).
 */
final class ModelInspector
{
    /** @var list<string> */
    private const array INT_DB_TYPES = [
        'int', 'integer', 'bigint', 'smallint', 'mediumint', 'tinyint',
        'int2', 'int4', 'int8', 'serial', 'bigserial', 'smallserial',
    ];

    /** @var list<string> */
    private const array FLOAT_DB_TYPES = [
        'float', 'double', 'real', 'decimal', 'numeric', 'float4', 'float8',
    ];

    /** @var list<string> */
    private const array DATETIME_DB_TYPES = [
        'datetime', 'timestamp', 'timestamptz', 'datetime2', 'smalldatetime',
    ];

    /** @var list<string> */
    private const array STRING_DB_TYPES = [
        'varchar', 'char', 'character varying', 'character', 'nvarchar', 'nchar',
        'string', 'text', 'tinytext', 'mediumtext', 'longtext', 'citext', 'uuid', 'ulid',
    ];

    /**
     * Inspects $modelClass and its database table.
     *
     * @throws InvalidArgumentException when $modelClass is not a concrete Eloquent Model class.
     * @throws RuntimeException when the model's table does not exist or has no columns.
     */
    public static function inspect(string $modelClass): InspectedModel
    {
        if (! class_exists($modelClass)) {
            throw new InvalidArgumentException("Model class {$modelClass} does not exist.");
        }

        $reflection = new ReflectionClass($modelClass);
        if ($reflection->isAbstract() || ! $reflection->isSubclassOf(Model::class)) {
            throw new InvalidArgumentException("Class {$modelClass} is not a concrete Eloquent Model.");
        }

        /** @var class-string<Model> $modelClass */
        /** @var Model $instance */
        $instance = $reflection->newInstance();
        $table = $instance->getTable();
        $connection = $instance->getConnectionName();
        $schema = Schema::connection($connection);

        if (! $schema->hasTable($table)) {
            throw new RuntimeException("Table `{$table}` for model {$modelClass} does not exist.");
        }

        $rawColumns = $schema->getColumns($table);
        if ($rawColumns === []) {
            throw new RuntimeException("Table `{$table}` for model {$modelClass} has no columns.");
        }

        $primaryKey = $instance->getKeyName();
        $hidden = array_values(array_map('strval', $instance->getHidden()));
        $casts = self::normalizeCasts($instance->getCasts());
        $usesSoftDeletes = in_array(SoftDeletes::class, class_uses_recursive($modelClass), true);
        $deletedAtColumn = $usesSoftDeletes && method_exists($instance, 'getDeletedAtColumn')
            ? (string) $instance->getDeletedAtColumn()
            : null;

        $columns = [];
        foreach ($rawColumns as $raw) {
            $name = $raw['name'];
            $typeName = $raw['type_name'];
            $fullType = $raw['type'];
            $nullable = $raw['nullable'];
            $default = $raw['default'];
            $hasDefault = $default !== null && strtoupper((string) $default) !== 'NULL';
            $autoIncrement = $raw['auto_increment'];

            [$kind, $displayType] = self::resolveKind($casts[$name] ?? null, $typeName, $fullType);

            $columns[] = new InspectedColumn(
                name: $name,
                kind: $kind,
                rawType: $displayType,
                nullable: $nullable,
                hasDefault: $hasDefault,
                primaryKey: $name === $primaryKey,
                autoIncrement: $autoIncrement,
                hidden: in_array($name, $hidden, true),
            );
        }

        $belongsTo = self::inspectBelongsTo($reflection, $instance);

        return new InspectedModel(
            className: $modelClass,
            shortName: $reflection->getShortName(),
            table: $table,
            primaryKey: $primaryKey,
            usesSoftDeletes: $usesSoftDeletes,
            deletedAtColumn: $deletedAtColumn,
            columns: $columns,
            belongsTo: $belongsTo,
            hidden: $hidden,
            casts: $casts,
        );
    }

    /**
     * Same as inspect(), returning null if the class or its database table cannot be read.
     */
    public static function inspectOrNull(string $modelClass): ?InspectedModel
    {
        try {
            return self::inspect($modelClass);
        } catch (Throwable) {
            return null;
        }
    }

    /**
     * @param  array<mixed, mixed>  $rawCasts
     * @return array<string, string>
     */
    private static function normalizeCasts(array $rawCasts): array
    {
        $out = [];
        foreach ($rawCasts as $column => $cast) {
            if (is_string($column) && is_string($cast)) {
                $out[$column] = $cast;
            }
        }

        return $out;
    }

    /**
     * Resolves a column's normalized FieldKind and human-readable type name from its Eloquent cast (if any)
     * or database column type.
     *
     * @return array{0: FieldKind, 1: string}
     */
    private static function resolveKind(?string $cast, string $dbTypeName, string $dbFullType): array
    {
        if ($cast !== null && $cast !== '') {
            $parts = explode(':', $cast, 2);
            $castHead = $parts[0];
            $castLower = strtolower($castHead);

            if (enum_exists($castHead)) {
                return [FieldKind::Other, self::shortClassName($castHead)];
            }

            return match ($castLower) {
                'bool', 'boolean' => [FieldKind::Bool, 'bool'],
                'int', 'integer' => [FieldKind::Int, 'int'],
                'real', 'float', 'double', 'decimal' => [FieldKind::Float, 'float'],
                'date', 'immutable_date' => [FieldKind::Date, 'date'],
                'datetime', 'immutable_datetime', 'custom_datetime', 'immutable_custom_datetime' => [FieldKind::DateTime, 'datetime'],
                'string', 'hashed' => [FieldKind::String, 'string'],
                'array', 'json', 'object', 'collection', 'encrypted' => [FieldKind::Other, $cast],
                default => class_exists($castHead)
                    ? [FieldKind::Other, self::shortClassName($castHead)]
                    : self::resolveFromDatabaseType($dbTypeName, $dbFullType),
            };
        }

        return self::resolveFromDatabaseType($dbTypeName, $dbFullType);
    }

    /**
     * @return array{0: FieldKind, 1: string}
     */
    private static function resolveFromDatabaseType(string $dbTypeName, string $dbFullType): array
    {
        $typeName = strtolower(trim($dbTypeName));
        $fullType = strtolower(trim($dbFullType));

        if ($typeName === 'bool' || $typeName === 'boolean' || $fullType === 'tinyint(1)') {
            return [FieldKind::Bool, $typeName !== '' ? $typeName : 'boolean'];
        }
        if (in_array($typeName, self::INT_DB_TYPES, true)) {
            return [FieldKind::Int, $typeName];
        }
        if (in_array($typeName, self::FLOAT_DB_TYPES, true)) {
            return [FieldKind::Float, $typeName];
        }
        if ($typeName === 'date') {
            return [FieldKind::Date, $typeName];
        }
        if (in_array($typeName, self::DATETIME_DB_TYPES, true)) {
            return [FieldKind::DateTime, $typeName];
        }
        if (in_array($typeName, self::STRING_DB_TYPES, true)) {
            return [FieldKind::String, $typeName];
        }

        return [FieldKind::Other, $typeName !== '' ? $typeName : $fullType];
    }

    /**
     * @param  ReflectionClass<Model>  $reflection
     * @return list<InspectedBelongsTo>
     */
    private static function inspectBelongsTo(ReflectionClass $reflection, Model $instance): array
    {
        $relations = [];

        foreach ($reflection->getMethods(ReflectionMethod::IS_PUBLIC) as $method) {
            if ($method->isStatic() || $method->isAbstract() || $method->getNumberOfRequiredParameters() > 0) {
                continue;
            }
            if (str_starts_with($method->getName(), '__')) {
                continue;
            }
            if (str_starts_with($method->getDeclaringClass()->getName(), 'Illuminate\\')) {
                continue;
            }

            $returnType = $method->getReturnType();
            if (! ($returnType instanceof ReflectionNamedType) || $returnType->isBuiltin()) {
                continue;
            }
            if (! is_a($returnType->getName(), BelongsTo::class, true)) {
                continue;
            }

            try {
                $relation = $method->invoke($instance);
            } catch (Throwable) {
                continue;
            }

            if (! ($relation instanceof BelongsTo)) {
                continue;
            }

            $related = $relation->getRelated();
            /** @var class-string<Model> $relatedClass */
            $relatedClass = $related::class;
            $relatedPrimaryKey = $related->getKeyName();
            $ownerKey = $relation->getOwnerKeyName();

            $relations[] = new InspectedBelongsTo(
                methodName: $method->getName(),
                foreignKey: $relation->getForeignKeyName(),
                ownerKey: $ownerKey,
                relatedClass: $relatedClass,
                relatedShortName: self::shortClassName($relatedClass),
                relatedTable: $related->getTable(),
                relatedPrimaryKey: $relatedPrimaryKey,
                usesCustomOwnerKey: $ownerKey !== $relatedPrimaryKey,
            );
        }

        return $relations;
    }

    private static function shortClassName(string $className): string
    {
        $pos = strrpos($className, '\\');

        return $pos === false ? $className : substr($className, $pos + 1);
    }
}
