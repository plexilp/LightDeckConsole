# LightDeck Console (Fork von QLC+) als Container ohne Bildschirm.
# Baut die Debian-Pakete aus dem Quelltext (wie die CI) und installiert sie in ein schlankes Debian 12.
# Bauen dauert je nach Rechner 20–60 Minuten. Aufruf aus dem Repo-Wurzelordner:
#   docker build -f lightdeck/docker/Dockerfile -t lightdeck-console .
# oder über lightdeck/docker/docker-compose.yml (z. B. in Portainer).

# ---------------------------------------------------------------- Pakete bauen
FROM debian:bookworm AS build
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates devscripts equivs fakeroot cmake \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /src/lightdeck-console
COPY . .
RUN sh lightdeck/packaging/prepare-debian.sh 0 \
 && apt-get update \
 && mk-build-deps -i -r -t "apt-get -y --no-install-recommends" debian/control \
 && dpkg-buildpackage -rfakeroot -b -us -uc --jobs=auto \
 && mkdir /debs && cp ../lightdeck-console_*.deb ../lightdeck-console-data_*.deb /debs/

# ---------------------------------------------------------------- Laufzeit
FROM debian:bookworm-slim
COPY --from=build /debs /tmp/debs
RUN apt-get update \
 && apt-get install -y --no-install-recommends /tmp/debs/*.deb \
 && rm -rf /var/lib/apt/lists/* /tmp/debs \
 && useradd --create-home --uid 1000 --groups dialout,plugdev,audio lightdeck \
 && mkdir -p /home/lightdeck/.qlcplus && chown -R lightdeck:lightdeck /home/lightdeck/.qlcplus
# (Ordner vor VOLUME anlegen, sonst legt Docker ihn root-eigen an und LightDeck kann nichts speichern)
USER lightdeck
ENV HOME=/home/lightdeck
WORKDIR /home/lightdeck
# Projekte, Anmeldung, Gerätedefinitionen und Einstellungen von QLC+
VOLUME ["/home/lightdeck/.qlcplus"]
EXPOSE 9999
# Art-Net/sACN: am einfachsten mit network_mode: host (siehe docker-compose.yml)
CMD ["lightdeck-console-headless"]
