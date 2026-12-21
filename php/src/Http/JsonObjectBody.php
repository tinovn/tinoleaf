<?php

declare(strict_types=1);

namespace Tinoleaf\Http;

use Illuminate\Http\Request;
use JsonException;
use stdClass;

/**
 * Decodes HTTP request bodies where the Tinoleaf contract requires a JSON object (`{}` -> `stdClass`),
 * strictly distinguishing JSON objects from JSON arrays (`[]`, `[1]`) and JSON scalars.
 */
final class JsonObjectBody
{
    /**
     * Decodes `$request->getContent()` into an associative map of top-level object properties
     * (keeping nested JSON objects as `stdClass`), or returns `null` if the body is malformed JSON
     * or any non-object JSON value (such as `[]`).
     *
     * @return array<string, mixed>|null
     */
    public static function decode(Request $request, bool $allowEmpty = true): ?array
    {
        $rawContent = $request->getContent();
        if (trim($rawContent) === '') {
            return $allowEmpty ? [] : null;
        }

        try {
            $decoded = json_decode($rawContent, false, 512, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            return null;
        }

        if (! ($decoded instanceof stdClass)) {
            return null;
        }

        $out = [];
        foreach (get_object_vars($decoded) as $k => $v) {
            $out[(string) $k] = $v;
        }

        return $out;
    }
}
