package com.jellyfish.newapp.tile;

import java.util.Map;

import com.jellyfish.newapp.config.MfeProperties;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.assertj.AssertableApplicationContext;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.boot.test.context.runner.ContextConsumer;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.env.SystemEnvironmentPropertySource;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Runs against the real application.yml, with a stand-in for the operating
 * system's environment variables, so it checks the names Spring Boot binds.
 */
@ExtendWith(OutputCaptureExtension.class)
class TileVersionResolverTest {

    private static final String WEATHER = "MFE_VERSIONOVERRIDES_WEATHER";

    @Configuration
    @EnableConfigurationProperties(MfeProperties.class)
    @Import(TileVersionResolver.class)
    static class Config {
    }

    private static void run(Map<String, Object> environment, ContextConsumer<AssertableApplicationContext> check) {
        new ApplicationContextRunner()
                .withInitializer(context -> context.getEnvironment().getPropertySources().replace(
                        StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME,
                        new SystemEnvironmentPropertySource(
                                StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME, environment)))
                .withInitializer(new ConfigDataApplicationContextInitializer())
                .withUserConfiguration(Config.class)
                .run(check);
    }

    private static ResolvedTile tile(AssertableApplicationContext context, String id) {
        assertThat(context).hasNotFailed();
        return context.getBean(TileVersionResolver.class).tiles().stream()
                .filter(tile -> tile.id().equals(id)).findFirst().orElseThrow();
    }

    private static void assertEveryTileUsesItsDefault(AssertableApplicationContext context) {
        assertThat(context).hasNotFailed();
        assertThat(context.getBean(TileVersionResolver.class).tiles()).hasSize(13)
                .allSatisfy(tile -> assertThat(tile.activeVersion()).isEqualTo(tile.defaultVersion()));
    }

    @Test
    void withoutOverridesEveryTileUsesItsDefault(CapturedOutput output) {
        run(Map.of(), context -> {
            assertEveryTileUsesItsDefault(context);
            assertThat(tile(context, "weather").moduleUrl()).isEqualTo("/tiles/weather/v1/index.js");
            assertThat(output).contains("No tile version overrides").doesNotContain("WARN");
        });
    }

    @Test
    void oneEnvironmentVariableSwitchesOneTile(CapturedOutput output) {
        run(Map.of(WEATHER, "v2"), context -> {
            ResolvedTile weather = tile(context, "weather");
            assertThat(weather.activeVersion()).isEqualTo("v2");
            assertThat(weather.defaultVersion()).isEqualTo("v1");
            assertThat(weather.version()).isEqualTo("2.0.0");
            assertThat(weather.moduleUrl()).isEqualTo("/tiles/weather/v2/index.js");
            assertThat(context.getBean(TileVersionResolver.class).tiles())
                    .filteredOn(tile -> !tile.id().equals("weather")).hasSize(12)
                    .allSatisfy(tile -> assertThat(tile.activeVersion()).isEqualTo("v1"));
            assertThat(output).containsPattern("INFO.*Tile 'weather' is overridden: active version 'v2'")
                    .doesNotContain("WARN");
        });
    }

    /** Spring Boot drops the dash of version-overrides; it does not turn it into an underscore. */
    @Test
    void theNameWithAnExtraUnderscoreIsNotBound() {
        run(Map.of("MFE_VERSION_OVERRIDES_WEATHER", "v2"), TileVersionResolverTest::assertEveryTileUsesItsDefault);
    }

    @Test
    void overridingWithTheDefaultIsStillLogged(CapturedOutput output) {
        run(Map.of(WEATHER, "v1"), context -> {
            assertThat(tile(context, "weather").activeVersion()).isEqualTo("v1");
            assertThat(output).containsPattern("INFO.*Tile 'weather' is overridden: active version 'v1'")
                    .doesNotContain("WARN");
        });
    }

    @ParameterizedTest
    @ValueSource(strings = {"v9", "2", "V2", "2.0.0", "", " "})
    void anUnknownVersionWarnsAndUsesTheDefault(String version, CapturedOutput output) {
        run(Map.of(WEATHER, version), context -> {
            assertEveryTileUsesItsDefault(context);
            assertThat(output)
                    .containsPattern("WARN.*tile 'weather': unknown version '" + version + "', available \\[v1, v2]")
                    .containsPattern("INFO.*Tile 'weather' is overridden: active version 'v1'");
        });
    }

    @Test
    void anUnknownTileWarnsAndTheOtherOverridesStillApply(CapturedOutput output) {
        run(Map.of("MFE_VERSIONOVERRIDES_WETTER", "v2", WEATHER, "v2"), context -> {
            assertThat(tile(context, "weather").activeVersion()).isEqualTo("v2");
            assertThat(output).containsPattern("WARN.*unknown tile 'wetter' \\(value 'v2'\\)");
        });
    }
}
