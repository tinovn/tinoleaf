<?php

declare(strict_types=1);

namespace Tinoleaf\Console\Stubs;

/**
 * Rendered source code and diagnostics produced by ResourceStubRenderer.
 */
final readonly class RenderedResource
{
    /**
     * @param  list<array{name: string, reason: string}>  $leftOut
     * @param  list<string>  $checks
     */
    public function __construct(
        public string $resourceSource,
        public string $policySource,
        public array $leftOut = [],
        public array $checks = [],
    ) {}
}
