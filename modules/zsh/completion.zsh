_jump() {
  _files -W "(${1//:/ })" -/;
}
compdef _jump grab jump

_p() { _jump $PROJECTS }
compdef _p p

_s() { _jump $SITES }
compdef _s s

_j() { _jump $JUMPPOINTS }
compdef _j j