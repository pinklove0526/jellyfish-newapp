# Built by CI and by Render. linux/amd64 only (Cloudflare Containers require it).

# --- Build: Microsoft Build of OpenJDK 17 + Maven (same toolchain as CI) ---
FROM --platform=linux/amd64 mcr.microsoft.com/openjdk/jdk:17-ubuntu AS build

ARG MAVEN_VERSION=3.9.16
ARG MAVEN_SHA512=831a8591fe20c8243b1dbe7d71e3244f31d1665b0804b2e825e38cbbe5ce0cafb8338851f90780735568773e0a6cd07bbec107cda0b896b008b861075358b6f6

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl \
 && rm -rf /var/lib/apt/lists/* \
 && curl -fsSLo /tmp/maven.tar.gz "https://archive.apache.org/dist/maven/maven-3/${MAVEN_VERSION}/binaries/apache-maven-${MAVEN_VERSION}-bin.tar.gz" \
 && echo "${MAVEN_SHA512}  /tmp/maven.tar.gz" | sha512sum -c - \
 && tar -xzf /tmp/maven.tar.gz -C /opt \
 && rm /tmp/maven.tar.gz
ENV PATH="/opt/apache-maven-${MAVEN_VERSION}/bin:${PATH}"

WORKDIR /app
# Resolve dependencies in their own layer so source-only changes rebuild fast.
COPY pom.xml .
RUN mvn -B -q dependency:go-offline
COPY src ./src
# The commit this image is built from, shown by the Deployed apps tile. Declared
# here so changing it only rebuilds the layers below. GIT_SHA wins; Render has no
# way to set it per commit, so its own RENDER_GIT_COMMIT is the fallback.
ARG GIT_SHA
ARG RENDER_GIT_COMMIT
RUN sha="${GIT_SHA:-${RENDER_GIT_COMMIT:-unknown}}" \
 && echo "Building with git.sha=${sha}" \
 && mvn -B -q package -DskipTests -Dgit.sha="${sha}" \
 && cp target/*.jar app.jar

# --- Runtime: minimal Microsoft Build of OpenJDK 17 ---
FROM --platform=linux/amd64 mcr.microsoft.com/openjdk/jdk:17-distroless

COPY --from=build /app/app.jar /app/app.jar
# Sized for a 512 MB, 0.1 CPU instance (Render free); see the README. Setting
# JAVA_TOOL_OPTIONS on the host replaces this whole list, without a rebuild.
# TieredStopAtLevel=1 (C1 compiler only) roughly halves startup time.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=50 -XX:+UseSerialGC -Xss512k -XX:ReservedCodeCacheSize=64m -XX:MaxMetaspaceSize=128m -XX:TieredStopAtLevel=1 -XX:+ExitOnOutOfMemoryError"
USER 1000:1000
# The app listens on $PORT, or 8080 when it is unset.
EXPOSE 8080
ENTRYPOINT ["/usr/jdk/bin/java", "-Djava.io.tmpdir=/tmp", "-jar", "/app/app.jar"]
