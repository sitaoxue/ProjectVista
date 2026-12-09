# Load with `source ./dev-env.sh` from bash or zsh.
if [ -n "${ZSH_VERSION:-}" ]; then
    _projectvista_env_file=${(%):-%x}
else
    _projectvista_env_file=${BASH_SOURCE[0]}
fi
_projectvista_dir=$(cd -- "$(dirname -- "$_projectvista_env_file")" && pwd -P)
unset _projectvista_env_file

export JAVA_HOME="$_projectvista_dir/.tools/temurin-25/Contents/Home"
export COLIMA_HOME="$HOME/.colima"
export DOCKER_CONFIG="$_projectvista_dir/.tools/docker"
export DOCKER_CONTEXT=colima-projectvista
export PATH="$JAVA_HOME/bin:$_projectvista_dir/.tools/node/bin:/opt/homebrew/bin:$PATH"
unset _projectvista_dir
