<?php

declare(strict_types=1);

namespace Tinoleaf\Exceptions;

/**
 * Thrown at boot time when a panel, cluster, resource, policy, builder, or cache configuration violates
 * Tinoleaf's static safety rules.
 */
final class PanelConfigurationException extends TinoleafException
{
    public static function global(string $message): self
    {
        return new self("Tinoleaf: {$message}");
    }

    public static function forPanel(string $panelId, string $message): self
    {
        return new self("Tinoleaf panel `{$panelId}`: {$message}");
    }
}
