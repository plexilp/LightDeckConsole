#!/usr/bin/perl
# Startet einen Befehl als „Subreaper“ (prctl PR_SET_CHILD_SUBREAPER): verwaiste Enkel-Prozesse – z. B. chrome_crashpad,
# den Chromium abgekoppelt startet – landen dann hier statt bei PID 1 und werden aufgeräumt. Ohne das bleibt im Container
# pro Browser-Lauf ein Zombie liegen (PID 1 = claude remote-control räumt nicht auf) und das Prozess-Limit läuft voll.
#   perl tools/dev/reap.pl node tools/dev/shot.js pendulum 2500 desk
use strict; use warnings; use POSIX ':sys_wait_h';
syscall(157, 36, 1, 0, 0, 0) == 0 or warn "prctl(PR_SET_CHILD_SUBREAPER) fehlgeschlagen: $!\n"; # 157 = prctl (x86_64), 36 = SUBREAPER
my $pid = fork() // die "fork: $!";
if ($pid == 0) { exec @ARGV or die "exec $ARGV[0]: $!"; }
my $code = 0;
while (1) {
  my $w = waitpid(-1, 0);          # blockierend: Hauptbefehl UND verwaiste Nachfahren einsammeln
  last if $w == -1;                # keine Kinder mehr
  $code = $? >> 8 if $w == $pid;
}
exit $code;
