package com.jellyfish.newapp.constant;

/** String literals of the tile version code. */
public final class MfeConstants {

    /** Folder name of a tile version, as in {@code /tiles/<id>/v1/index.js}. */
    public static final String VERSION_KEY_PATTERN = "v[0-9]+";

    public static final String TILE_PREFIX = "Tile '";
    public static final String NEEDS_VERSIONS = "' needs at least one entry in versions";
    public static final String BAD_VERSION_KEY = "' versions must be named v1, v2, ...: '";
    public static final String NEEDS_VERSION_DETAILS = "' needs a version number and a module-url for '";
    public static final String NEEDS_VERSION_NUMBER = "' needs a version number for '";
    public static final String BAD_MODULE_URL =
            "' module-url must be a same-origin path starting with a single '/', in '";
    public static final String BAD_DEFAULT_VERSION = "' default-version must be one of its versions, not '";
    public static final String QUOTE = "'";

    public static final String PATH_SEPARATOR = "/";
    public static final String PROTOCOL_RELATIVE_PREFIX = "//";

    public static final String LOG_NO_OVERRIDES = "No tile version overrides; every tile uses its default version";
    public static final String LOG_UNKNOWN_TILE =
            "Ignoring version override for unknown tile '{}' (value '{}'); known tiles: {}";
    public static final String LOG_UNKNOWN_VERSION =
            "Ignoring version override for tile '{}': unknown version '{}', available {}; using default '{}'";
    public static final String LOG_ACTIVE_VERSION =
            "Tile '{}' is overridden: active version '{}' ({}), default '{}', module {}";

    private MfeConstants() {
    }
}
