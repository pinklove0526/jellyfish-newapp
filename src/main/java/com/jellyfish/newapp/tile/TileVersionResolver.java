package com.jellyfish.newapp.tile;

import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.jellyfish.newapp.config.MfeProperties;
import com.jellyfish.newapp.config.MfeProperties.Tile;
import com.jellyfish.newapp.constant.MfeConstants;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.CollectionUtils;
import org.springframework.util.ObjectUtils;
import org.springframework.util.StringUtils;

/**
 * Picks the active version of every tile, once, at startup: the override if it
 * names a version the tile has, otherwise the tile's default. A bad override is
 * logged and ignored, so it can never stop the app.
 */
@Component
public class TileVersionResolver {

    private static final Logger log = LoggerFactory.getLogger(TileVersionResolver.class);

    private final List<ResolvedTile> tiles;

    public TileVersionResolver(MfeProperties properties) {
        Map<String, String> overrides = properties.versionOverrides();
        logOverrides(properties.tiles(), overrides);
        this.tiles = properties.tiles().stream()
                .map(tile -> ResolvedTile.of(tile, activeVersion(tile, overrides.get(tile.id()))))
                .toList();
    }

    /** Every configured tile with its active version, in display order. */
    public List<ResolvedTile> tiles() {
        return tiles;
    }

    private static String activeVersion(Tile tile, String override) {
        return isAvailable(tile, override) ? override : tile.defaultVersion();
    }

    private static boolean isAvailable(Tile tile, String version) {
        return StringUtils.hasText(version) && tile.versions().containsKey(version);
    }

    private static void logOverrides(List<Tile> tiles, Map<String, String> overrides) {
        if (CollectionUtils.isEmpty(overrides)) {
            log.info(MfeConstants.LOG_NO_OVERRIDES);
            return;
        }
        Map<String, Tile> byId = tiles.stream().collect(Collectors.toMap(Tile::id, Function.identity()));
        overrides.forEach((id, version) -> {
            Tile tile = byId.get(id);
            if (ObjectUtils.isEmpty(tile)) {
                log.warn(MfeConstants.LOG_UNKNOWN_TILE, id, version, tiles.stream().map(Tile::id).toList());
                return;
            }
            if (Boolean.FALSE.equals(isAvailable(tile, version))) {
                log.warn(MfeConstants.LOG_UNKNOWN_VERSION, id, version, tile.versions().keySet(),
                        tile.defaultVersion());
            }
            String active = activeVersion(tile, version);
            log.info(MfeConstants.LOG_ACTIVE_VERSION, id, active, tile.versions().get(active).version(),
                    tile.defaultVersion(), tile.versions().get(active).moduleUrl());
        });
    }
}
