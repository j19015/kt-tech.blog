# 使い方: zsh -f hook-test.zsh old|new  （記事のコードを関数ごとそのまま使う）
export HOME=$(mktemp -d); mkdir -p $HOME/work/project-a/sub $HOME/work/project-abc $HOME/work/other
unset CLAUDE_CONFIG_DIR
if [[ $1 == old ]]; then
_claude_config_switch() {
  case "$PWD" in
    "$HOME/work/project-a"*)
      export CLAUDE_CONFIG_DIR="$HOME/.alt-claude" ;;
    *)
      unset CLAUDE_CONFIG_DIR ;;
  esac
}
else
_claude_config_switch() {
  case "$PWD" in
    "$HOME/work/project-a"|"$HOME/work/project-a/"*)
      export CLAUDE_CONFIG_DIR="$HOME/.alt-claude" ;;
    *)
      unset CLAUDE_CONFIG_DIR ;;
  esac
}
fi
autoload -U add-zsh-hook
add-zsh-hook chpwd _claude_config_switch
_claude_config_switch   # シェル起動時にも即適用
r="$1:"
for d in work/project-a work/project-a/sub work/project-abc work/other work/project-a .; do
  cd "$HOME/$d"; v=${CLAUDE_CONFIG_DIR-}; r+=" $d=[${v/#$HOME/~}]"
done
# 対象の中でシェルを起動したとき（最後の行だけで切り替わるか）
cd -q "$HOME/work/project-a/sub"; unset CLAUDE_CONFIG_DIR; _claude_config_switch; v=${CLAUDE_CONFIG_DIR-}; r+=" startup-in-sub=[${v/#$HOME/~}]"
print -r -- "::notice::zsh $ZSH_VERSION $OSTYPE $r"
