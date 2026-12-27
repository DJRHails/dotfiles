# shellcheck shell=bash
# Setup repo, depends on os: https://docs.docker.com/engine/install
# Install Docker engine: `docker-ce docker-ce-cli containerd.io`
# sudo systemctl start docker
# sudo usermod -aG docker `whoami`

platform::sudo apt-get install -y \
    ca-certificates \
    curl \
    gnupg \
    lsb-release

# An existing keyring is kept: gpg would prompt over it, and `--yes` on a failed download would
# delete it. `--yes` covers the empty file left by an interrupted run.
[ -s /usr/share/keyrings/docker-archive-keyring.gpg ] \
  || curl -fsSL https://download.docker.com/linux/ubuntu/gpg \
  | platform::sudo gpg --yes --dearmor -o /usr/share/keyrings/docker-archive-keyring.gpg

 echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/docker-archive-keyring.gpg] https://download.docker.com/linux/ubuntu \
  $(lsb_release -cs) stable" | platform::sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

platform::sudo apt-get update

platform::sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin

platform::sudo groupadd docker
platform::sudo usermod -aG docker "$USER"
log::warning "Added $USER to the docker group; log out and back in (or run 'newgrp docker' in your shell) for it to take effect"