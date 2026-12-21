#!/usr/bin/env bash
# Run in Azure Cloud Shell (Bash). This script never switches the startup command.
set +x
set -euo pipefail
umask 077
cd -- "$(dirname -- "$0")"
fail() { printf '%s\n' "$1" >&2; exit 1; }
[[ $# == 3 && ( $1 == check || $1 == upload ) ]] || fail 'Usage: bash stage.sh check|upload RESOURCE_GROUP WEB_APP'
group=$2
app=$3
[[ $app =~ ^ets-ipm-dev-[a-z0-9-]+$ && $group =~ ^[a-zA-Z0-9_-]+$ ]] || fail 'Expected the development site and its resource group.'
command -v az >/dev/null || fail 'Use Azure Cloud Shell in Bash mode.'
args=(--resource-group "$group" --name "$app" --only-show-errors)
info=$(az webapp show "${args[@]}" -o json | jq -er '.name, .state, .reserved, .httpsOnly, .defaultHostName, (.appServicePlanId // .serverFarmId)')
mapfile -t fields <<< "$info"
[[ ${fields[0]} == "$app" && ${fields[1]} == Running && ${fields[2],,} == true ]] || fail 'Expected a running Linux DEV site.'
host=${fields[4]}
[[ $host =~ ^${app}(-[a-z0-9]+)?(\.[a-z0-9-]+)?\.azurewebsites\.net$ ]] || fail 'Unexpected Azure hostname.'
tier=$(az appservice plan show --ids "${fields[5]}" --query sku.name --only-show-errors -o tsv)
stack=$(az webapp config show "${args[@]}" --query linuxFxVersion -o tsv)
printf 'Linux DEV | plan %s | stack %s | HTTPS Only %s\n' "$tier" "$stack" "${fields[3]}"
[[ $tier == F1 && ${stack^^} == 'NODE|24-LTS' ]] || fail 'Check the plan and runtime. Do not upgrade to proceed.'
[[ ${fields[3],,} == true ]] || fail 'HTTPS Only must be on before upload.'
sha256sum --check release.sha256
files=(ets-dev-*.tar.gz)
[[ ${#files[@]} == 1 && ${files[0]} =~ ^ets-dev-[0-9a-f]{12}\.tar\.gz$ ]] || fail 'Expected one build archive.'
archive=${files[0]}
[[ $(sha256sum "$archive") == "$(cat release.sha256)" ]] || fail 'Check the archive checksum.'
if [[ $1 == check ]]; then
  echo 'Preflight passed. No Azure changes.'
  exit 0
fi
# Obtain the SCM hostname from the current resource. Never send tokens to an arbitrary host.
scm=$(az webapp show "${args[@]}" --query "enabledHostNames[?contains(@, '.scm.')] | [0]" -o tsv)
[[ $scm == "${host%%.*}.scm.${host#*.}" ]] || fail 'Unexpected SCM hostname. No files uploaded.'
# Upload under /home/site, a sibling of wwwroot. No ZipDeploy, restart or publish profile.
name="ets-upload-$(openssl rand -hex 10)"
work=$(mktemp -d)
trap 'rm -f -- "$work/check" "$work/settings.json"; rmdir -- "$work"' EXIT
az webapp config show "${args[@]}" --query '{appCommandLine:appCommandLine, linuxFxVersion:linuxFxVersion}' -o json > "$work/settings.json"
token=$(az account get-access-token --resource https://management.azure.com/ --query accessToken -o tsv --only-show-errors)
[[ -n $token ]] || fail 'Missing Azure login.'
send() {
  local url="https://$scm/api/vfs/site/$name.$2"
  printf 'Authorization: Bearer %s\n' "$token" | curl -q -fsS --header @- --header 'If-None-Match: *' --upload-file "$1" --output /dev/null "$url"
  printf 'Authorization: Bearer %s\n' "$token" | curl -q -fsS --header @- --output "$work/check" "$url"
  cmp -s "$1" "$work/check" || fail 'Upload did not verify. Keep the existing startup command.'
}
send "$work/settings.json" json
send "$archive" tar.gz
unset token
echo "Upload verified. Existing app untouched. Upload ID: $name"
release="/home/ets-dev-${name#ets-upload-}"
digest=$(sha256sum "$archive" | cut -d' ' -f1)
cat <<STEPS

In App Service > SSH, run this block during a quiet window. It stops on errors.
(
  set -eu
  umask 077
  cd /home/site
  echo '$digest  $name.tar.gz' | sha256sum -c -
  mkdir '$release'
  tar -xzf '$name.tar.gz' -C '$release'
  cd '$release'
  node snapshot.cjs '$name'
)
Only after snapshot verification (including any configured legacy data), run this separately in SSH:
node $release/launch.cjs init

After verification and recording the previous startup command, the new command is:
node $release/launch.cjs
STEPS
