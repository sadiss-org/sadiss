#!/usr/bin/env bash
# Checks which packages the pre-push hook tests for a push. Each case builds a small repo with a
# server/ and an admin_client/ package, pushes to a bare remote with the hook installed, and reads
# which packages the hook ran its commands in. npx is replaced by a stub, so nothing is installed.
#
# Run: bash .githooks/test-pre-push.sh

set -u

hook="$(cd "$(dirname "$0")" && pwd)/pre-push"
failures=0

scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT

# npx that only reports where it was called from.
mkdir -p "$scratch/bin"
cat > "$scratch/bin/npx" <<'EOF'
#!/usr/bin/env bash
echo "ran in $(basename "$PWD")"
EOF
chmod +x "$scratch/bin/npx"
export PATH="$scratch/bin:$PATH"

# A clone of a fresh remote whose master has one commit touching both packages.
new_clone() {
  local name="$1"
  git init -q --bare -b master "$scratch/$name-remote.git"
  git clone -q "$scratch/$name-remote.git" "$scratch/$name" 2>/dev/null
  cd "$scratch/$name" || exit 1
  git config user.email t@t
  git config user.name t
  mkdir -p .githooks server admin_client
  cp "$hook" .githooks/pre-push
  git config core.hooksPath .githooks
  echo 1 > server/a.ts
  echo 1 > admin_client/a.ts
  git add -A
  git commit -qm base
  git push -q --no-verify origin master
}

commit_in() {
  echo "$RANDOM" >> "$1/a.ts"
  git add -A
  git commit -qm "change $1"
}

# Pushes the current branch and prints the packages the hook ran in, one per line.
packages_checked() {
  git push origin "$@" 2>&1 | sed -n 's/^ran in //p' | sort -u
}

expect() {
  local case="$1" want="$2" got="$3"
  if [ "$want" = "$got" ]; then
    echo "ok   $case"
  else
    echo "FAIL $case: wanted [$(echo "$want" | tr '\n' ' ')] got [$(echo "$got" | tr '\n' ' ')]"
    failures=$((failures + 1))
  fi
}

# A new branch made from origin/master after master moved on: only the branch's own change counts.
new_clone moved
git checkout -q -b fix origin/master
commit_in admin_client
git checkout -q master
commit_in server
git push -q --no-verify origin master
git checkout -q fix
expect "new branch tracking origin/master, after master moved" "admin_client" "$(packages_checked fix)"

# The second push of a branch checks only what that push adds.
commit_in admin_client
git push -q --no-verify origin fix
commit_in server
expect "second push of a branch" "server" "$(packages_checked fix)"

# A branch rebased onto a master that moved checks the branch's change, not master's.
new_clone rebased
git checkout -q -b fix
commit_in admin_client
git push -q --no-verify -u origin fix
git checkout -q master
commit_in server
git push -q --no-verify origin master
git checkout -q fix
git rebase -q master
expect "branch rebased onto a newer master, force-pushed" "admin_client" "$(packages_checked --force fix)"

# A branch with no commit in common with the default branch checks every package.
new_clone orphan
git checkout -q --orphan fresh
echo 1 > notes.txt
git add -A
git commit -qm orphan
expect "orphan branch, no base to compare with" "$(printf 'admin_client\nserver')" "$(packages_checked fresh)"

# Deleting a remote branch checks nothing.
expect "deleting a branch" "" "$(packages_checked --delete fix)"

if [ "$failures" -ne 0 ]; then
  echo "$failures case(s) failed"
  exit 1
fi
echo "all cases passed"
