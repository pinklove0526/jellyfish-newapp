package com.jellyfish.newapp.config;

import java.util.Arrays;
import java.util.List;
import java.util.Map;

import com.jellyfish.newapp.config.MfeProperties.Tile;
import com.jellyfish.newapp.config.MfeProperties.Version;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

class MfePropertiesTest {

    private static Tile tile(String id) {
        return new Tile(id, "Title", "v1", v1("1.0.0", "/tiles/" + id + "/v1/index.js"), true, "Apps", "small", "cyan");
    }

    private static Map<String, Version> v1(String version, String moduleUrl) {
        return Map.of("v1", new Version(version, moduleUrl));
    }

    @Test
    void nullOrEmptyTilesBecomeAnEmptyManifest() {
        assertThat(new MfeProperties(null, null).tiles()).isEmpty();
        assertThat(new MfeProperties(List.of(), null).tiles()).isEmpty();
    }

    @Test
    void keepsTilesInConfiguredOrder() {
        assertThat(new MfeProperties(List.of(tile("b"), tile("a")), null).tiles())
                .extracting(Tile::id).containsExactly("b", "a");
    }

    @Test
    void rejectsDuplicateIds() {
        assertThatIllegalArgumentException()
                .isThrownBy(() -> new MfeProperties(List.of(tile("clock"), tile("clock")), null))
                .withMessageContaining("Duplicate tile id: clock");
    }

    @ParameterizedTest
    @ValueSource(strings = {"", " ", "Clock", "1clock", "my_tile", "a b"})
    void rejectsBadIds(String id) {
        assertThatIllegalArgumentException().isThrownBy(() -> tile(id));
    }

    @Test
    void rejectsNullIds() {
        assertThatIllegalArgumentException().isThrownBy(() -> tile(null));
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "  ", "tiles/a.js", "//evil.example/a.js", "https://evil.example/a.js", "javascript:alert(1)"})
    void rejectsModuleUrlsThatAreNotSameOriginPaths(String url) {
        assertThatIllegalArgumentException()
                .isThrownBy(() -> new Tile("a", "A", "v1", v1("1.0.0", url), true, "Apps", "small", "cyan"))
                .withMessageContaining("module-url");
    }

    @Test
    void rejectsMissingTitleVersionGroupOrColour() {
        assertThatIllegalArgumentException()
                .isThrownBy(() -> new Tile("a", " ", "v1", v1("1.0.0", "/a.js"), true, "Apps", "small", "cyan"));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> new Tile("a", "A", "v1", v1(null, "/a.js"), true, "Apps", "small", "cyan"));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> new Tile("a", "A", "v1", v1("1.0.0", "/a.js"), true, "", "small", "cyan"));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> new Tile("a", "A", "v1", v1("1.0.0", "/a.js"), true, "Apps", "small", null));
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "huge", "Small"})
    void rejectsUnknownSizes(String size) {
        assertThatIllegalArgumentException()
                .isThrownBy(() -> new Tile("a", "A", "v1", v1("1.0.0", "/a.js"), true, "Apps", size, "cyan"))
                .withMessageContaining("size");
    }

    @ParameterizedTest
    @ValueSource(strings = {"Cyan", "w3-win8-cyan", "cy an", "\"><x"})
    void rejectsColourNamesThatCouldInjectClassesOrMarkup(String colour) {
        assertThatIllegalArgumentException()
                .isThrownBy(() -> new Tile("a", "A", "v1", v1("1.0.0", "/a.js"), true, "Apps", "small", colour));
    }

    @Test
    void tilesListIsDefensivelyCopied() {
        Tile[] source = {tile("a")};
        List<Tile> input = new java.util.ArrayList<>(Arrays.asList(source));
        MfeProperties properties = new MfeProperties(input, null);
        input.add(tile("b"));
        assertThat(properties.tiles()).hasSize(1);
    }

    @Test
    void rejectsMissingVersionsBadKeysAndUnknownDefaults() {
        Version ok = new Version("1.0.0", "/a.js");
        assertThatIllegalArgumentException().isThrownBy(() -> versioned("v1", null)).withMessageContaining("versions");
        assertThatIllegalArgumentException().isThrownBy(() -> versioned("v1", Map.of())).withMessageContaining("versions");
        assertThatIllegalArgumentException().isThrownBy(() -> versioned("latest", Map.of("latest", ok)))
                .withMessageContaining("v1, v2");
        assertThatIllegalArgumentException().isThrownBy(() -> versioned("v2", Map.of("v1", ok)))
                .withMessageContaining("default-version");
        assertThatIllegalArgumentException().isThrownBy(() -> versioned(null, Map.of("v1", ok)))
                .withMessageContaining("default-version");
    }

    private static Tile versioned(String defaultVersion, Map<String, Version> versions) {
        return new Tile("a", "A", defaultVersion, versions, true, "Apps", "small", "cyan");
    }
}
