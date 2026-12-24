package com.jellyfish.newapp.controller;

import java.time.Instant;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(ServerStatusController.class)
@ExtendWith(OutputCaptureExtension.class)
class ServerStatusControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    private JsonNode serverStatus() throws Exception {
        String body = mockMvc.perform(get("/api/server-status"))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(body);
    }

    /** The site is public: a new field here has to be a deliberate decision. */
    @Test
    void exposesExactlyTheseFieldsAndNoFreeText() throws Exception {
        JsonNode body = serverStatus();
        assertThat(body.fieldNames()).toIterable().containsExactlyInAnyOrder(
                "uptimeMs", "heapUsedBytes", "heapMaxBytes", "liveThreadCount", "availableProcessors", "timestamp");
        body.fields().forEachRemaining(field -> {
            if (field.getKey().equals("timestamp")) {
                assertThat(field.getValue().asText()).matches("\\d{4}-\\d{2}-\\d{2}T[\\d:.]+Z");
            } else {
                assertThat(field.getValue().isIntegralNumber()).as(field.getKey()).isTrue();
            }
        });
    }

    @Test
    void reportsPlausibleCurrentValues() throws Exception {
        JsonNode body = serverStatus();
        assertThat(body.get("uptimeMs").asLong()).isPositive();
        assertThat(body.get("heapUsedBytes").asLong()).isPositive()
                .isLessThanOrEqualTo(body.get("heapMaxBytes").asLong());
        assertThat(body.get("liveThreadCount").asInt()).isPositive();
        assertThat(body.get("availableProcessors").asInt()).isEqualTo(Runtime.getRuntime().availableProcessors());
        assertThat(Instant.parse(body.get("timestamp").asText()))
                .isBetween(Instant.now().minusSeconds(60), Instant.now());
        assertThat(serverStatus().get("uptimeMs").asLong()).isGreaterThanOrEqualTo(body.get("uptimeMs").asLong());
    }

    @Test
    void doesNotLogRequests(CapturedOutput output) throws Exception {
        serverStatus(); // the first request also logs the servlet's own start-up
        int before = output.getAll().length();
        serverStatus();
        assertThat(output.getAll().substring(before)).isEmpty();
    }
}
