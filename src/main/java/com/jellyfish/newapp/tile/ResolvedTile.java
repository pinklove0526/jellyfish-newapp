package com.jellyfish.newapp.tile;

import java.util.Map;

import com.jellyfish.newapp.config.MfeProperties.Tile;
import com.jellyfish.newapp.config.MfeProperties.Version;

/**
 * One manifest entry as the shell gets it. {@code version} and {@code moduleUrl}
 * are those of the active version; the shell falls back to
 * {@code versions[defaultVersion]} if that one fails.
 */
public record ResolvedTile(
        String id,
        String title,
        String version,
        String moduleUrl,
        boolean enabled,
        String group,
        String size,
        String color,
        String activeVersion,
        String defaultVersion,
        Map<String, Version> versions) {

    static ResolvedTile of(Tile tile, String activeVersion) {
        Version active = tile.versions().get(activeVersion);
        return new ResolvedTile(tile.id(), tile.title(), active.version(), active.moduleUrl(), tile.enabled(),
                tile.group(), tile.size(), tile.color(), activeVersion, tile.defaultVersion(), tile.versions());
    }
}
