<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Delegates JsonSerializable::jsonSerialize() to the shared Reflection codec in Json::toJsonValue(). */
trait SerializesToSchemaJson
{
    public function jsonSerialize(): mixed
    {
        return Json::toJsonValue($this);
    }
}
