package com.jellyfish.newapp.constant;

/** String literals of the server status endpoint. */
public final class ServerStatusConstants {

    public static final String PATH = "/api/server-status";

    public static final String LOG_READY =
            "Server status is served at {}: heap max {} bytes, {} processors available";

    private ServerStatusConstants() {
    }
}
