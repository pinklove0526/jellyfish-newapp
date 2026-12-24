package com.jellyfish.newapp.controller;

import java.lang.management.ManagementFactory;
import java.lang.management.MemoryUsage;
import java.time.Instant;

import com.jellyfish.newapp.constant.ServerStatusConstants;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * A few harmless numbers about this JVM, for the Server status tile. The site is
 * public: do not add anything that identifies the machine or its configuration
 * (environment, system properties, host names, addresses, paths, JVM arguments).
 */
@RestController
public class ServerStatusController {

    private static final Logger log = LoggerFactory.getLogger(ServerStatusController.class);

    public ServerStatusController() {
        ServerStatus status = ServerStatus.now();
        log.info(ServerStatusConstants.LOG_READY, ServerStatusConstants.PATH, status.heapMaxBytes(),
                status.availableProcessors());
    }

    /** Polled by every open tile, so it does not log. */
    @GetMapping(ServerStatusConstants.PATH)
    public ResponseEntity<ServerStatus> serverStatus() {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(ServerStatus.now());
    }

    /**
     * The whole response.
     *
     * @param uptimeMs     milliseconds since the JVM started
     * @param heapMaxBytes null if the JVM has no defined maximum
     */
    public record ServerStatus(
            long uptimeMs,
            long heapUsedBytes,
            Long heapMaxBytes,
            int liveThreadCount,
            int availableProcessors,
            Instant timestamp) {

        static ServerStatus now() {
            MemoryUsage heap = ManagementFactory.getMemoryMXBean().getHeapMemoryUsage();
            return new ServerStatus(
                    ManagementFactory.getRuntimeMXBean().getUptime(),
                    heap.getUsed(),
                    heap.getMax() < 0 ? null : heap.getMax(),
                    ManagementFactory.getThreadMXBean().getThreadCount(),
                    ManagementFactory.getOperatingSystemMXBean().getAvailableProcessors(),
                    Instant.now());
        }
    }
}
