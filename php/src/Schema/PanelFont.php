<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** UI sans-serif font key ($defs/PanelFont, schema/v1 1.18). */
enum PanelFont: string
{
    case Inter = 'inter';
    case Nunito = 'nunito';
    case Plex = 'plex';
    case Source = 'source';
    case System = 'system';
}
