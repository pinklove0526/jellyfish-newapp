package com.jellyfish.newapp.config;

import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import com.jellyfish.newapp.constant.MfeConstants;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.util.Assert;
import org.springframework.util.CollectionUtils;
import org.springframework.util.ObjectUtils;
import org.springframework.util.StringUtils;

/**
 * The tiles the shell may load, bound from {@code mfe.tiles} in application.yml.
 * Validation runs at startup, so a bad manifest stops the app instead of
 * reaching the browser. The one exception is {@code versionOverrides}: it is meant
 * to be set per environment while the app is live, so a bad entry must not stop
 * the app. {@link com.jellyfish.newapp.tile.TileVersionResolver} checks it.
 *
 * @param tiles            the tiles, in display order
 * @param versionOverrides tile id to version, such as {@code weather=v2}
 */
@ConfigurationProperties(prefix = "mfe")
public record MfeProperties(List<Tile> tiles, Map<String, String> versionOverrides) {

    public MfeProperties {
        tiles = CollectionUtils.isEmpty(tiles) ? List.of() : List.copyOf(tiles);
        versionOverrides = CollectionUtils.isEmpty(versionOverrides)
                ? Map.of()
                : Collections.unmodifiableMap(new LinkedHashMap<>(versionOverrides));
        Set<String> seen = new HashSet<>();
        for (Tile tile : tiles) {
            Assert.isTrue(seen.add(tile.id()), () -> "Duplicate tile id: " + tile.id());
        }
    }

    /**
     * One manifest entry.
     *
     * @param id        stable identifier, also used as the tile's DOM key
     * @param title     human-readable name
     * @param defaultVersion key in {@code versions} that is used unless overridden,
     *                       and that the shell falls back to
     * @param versions  the released versions by folder name, such as {@code v1}
     * @param enabled   whether the shell should load the tile
     * @param group     heading the tile is listed under
     * @param size      small, wide or large
     * @param color     w3-colors-win8 name, without the {@code w3-win8-} prefix
     */
    public record Tile(
            String id,
            String title,
            String defaultVersion,
            Map<String, Version> versions,
            @DefaultValue("true") boolean enabled,
            @DefaultValue("Apps") String group,
            @DefaultValue("small") String size,
            String color) {

        private static final Set<String> SIZES = Set.of("small", "wide", "large");

        public Tile {
            Assert.isTrue(StringUtils.hasText(id) && id.matches("[a-z][a-z0-9-]*"),
                    () -> "Tile id must be lower-case letters, digits and dashes: '" + id + "'");
            Assert.hasText(title, () -> "Tile '" + id + "' needs a title");
            Assert.isTrue(Boolean.FALSE.equals(CollectionUtils.isEmpty(versions)),
                    () -> MfeConstants.TILE_PREFIX + id + MfeConstants.NEEDS_VERSIONS);
            versions.forEach((key, version) -> checkVersion(id, key, version));
            versions = Collections.unmodifiableMap(new LinkedHashMap<>(versions));
            Assert.isTrue(StringUtils.hasText(defaultVersion) && versions.containsKey(defaultVersion),
                    () -> MfeConstants.TILE_PREFIX + id + MfeConstants.BAD_DEFAULT_VERSION + defaultVersion
                            + MfeConstants.QUOTE);
            Assert.hasText(group, () -> "Tile '" + id + "' needs a group");
            Assert.isTrue(SIZES.contains(size), () -> "Tile '" + id + "' size must be one of " + SIZES);
            Assert.isTrue(StringUtils.hasText(color) && color.matches("[a-z0-9]+"),
                    () -> "Tile '" + id + "' needs a colour name such as 'cyan'");
        }

        private static void checkVersion(String id, String key, Version version) {
            Assert.isTrue(StringUtils.hasText(key) && key.matches(MfeConstants.VERSION_KEY_PATTERN),
                    () -> MfeConstants.TILE_PREFIX + id + MfeConstants.BAD_VERSION_KEY + key + MfeConstants.QUOTE);
            Assert.isTrue(Boolean.FALSE.equals(ObjectUtils.isEmpty(version)),
                    () -> MfeConstants.TILE_PREFIX + id + MfeConstants.NEEDS_VERSION_DETAILS + key
                            + MfeConstants.QUOTE);
            Assert.hasText(version.version(),
                    () -> MfeConstants.TILE_PREFIX + id + MfeConstants.NEEDS_VERSION_NUMBER + key
                            + MfeConstants.QUOTE);
            String url = version.moduleUrl();
            Assert.isTrue(StringUtils.hasText(url) && url.startsWith(MfeConstants.PATH_SEPARATOR)
                            && Boolean.FALSE.equals(url.startsWith(MfeConstants.PROTOCOL_RELATIVE_PREFIX)),
                    () -> MfeConstants.TILE_PREFIX + id + MfeConstants.BAD_MODULE_URL + key + MfeConstants.QUOTE);
        }
    }

    /**
     * One released version of a tile.
     *
     * @param version   version number shown to people, such as {@code 1.0.0}
     * @param moduleUrl same-origin path of the ES module the shell imports
     */
    public record Version(String version, String moduleUrl) {
    }
}
