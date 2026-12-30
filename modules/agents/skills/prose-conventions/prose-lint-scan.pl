#!/usr/bin/env perl
# prose-lint-scan.pl — the matching half of prose-lint.sh: every rule, one process.
#
# Usage: prose-lint-scan.pl <file ...>   (rules on stdin, one per line, in report order)
#   scan   <category> <pattern>                     report each matching line
#   count  <category> <pattern> <threshold> <noun> <line|each>
#          report a file with more matching lines, or matches in prose lines with `each`
# Fields are tab-separated. Consecutive `count` rules are reported file by file.
# Exits 1 when anything matched, 2 when a file cannot be read.
use strict;
use warnings;
use utf8;
use open qw(:std :encoding(UTF-8));
use Encode qw(decode);

my ($red, $yellow, $cyan, $bold, $reset) = map { "\e[$_" . 'm' } '0;31', '0;33', '0;36', '1', '0';
my $total_hits = 0;

# Patterns use ripgrep's dialect, whose POSIX classes are ASCII-only. Perl's are
# Unicode on decoded text, so they are spelled out.
sub compile {
    my ($pattern, $flags) = @_;
    $pattern =~ s/\[:alnum:\]/a-zA-Z0-9/g;
    $pattern =~ s/\[:space:\]/\\t\\n\\x0b\\f\\r /g;
    return qr/(?$flags:$pattern)/;
}

sub read_lines {
    my ($path) = @_;
    die_unreadable($path, "is a directory") if -d $path;
    open my $handle, "<:raw", $path or die_unreadable($path, $!);
    my $text = decode('UTF-8', do { local $/; <$handle> } // '');
    $text =~ s/^\x{FEFF}//;
    return [split /\n/, $text];
}

sub die_unreadable {
    my ($path, $reason) = @_;
    print STDERR "prose-lint: cannot read ", decode('UTF-8', $path), ": $reason\n";
    exit 2;
}

# Markdown tables, imports and YAML frontmatter keys are not prose.
sub is_prose {
    my ($line) = @_;
    return $line !~ /^\s*\|/ && $line !~ /^import\s/ && $line !~ /^[a-z][a-zA-Z_-]*:(?:\s|$)/;
}

# One hit per distinct match, so a second banned word on the line is not hidden
# behind the first. Patterns that anchor on a neighbouring character carry it
# into the span, so it is trimmed before duplicates are dropped.
sub scan {
    my ($files, $category, $pattern) = @_;
    my $re = compile($pattern, 'i');
    for my $file (@$files) {
        my $number = 0;
        for my $line (@{ $file->{lines} }) {
            $number++;
            next unless $line =~ $re && is_prose($line);
            my %seen;
            while ($line =~ /($re)/g) {
                (my $span = $1) =~ s/^[^\p{Alnum}]+//;
                next if $seen{ lc $span }++;
                $total_hits++;
                printf "$yellow%-24s$reset $red\"%s\"$reset  %s  $cyan%s:%s$reset\n",
                    "[$category]", $span, $line, $file->{name}, $number;
            }
        }
    }
    return;
}

sub count {
    my ($file, $category, $pattern, $threshold, $noun, $unit) = @_;
    my $re = compile($pattern, '-i');
    my $matching = 0;
    for my $line (@{ $file->{lines} }) {
        # A table row can hold a dash in every empty cell.
        next if $unit eq 'each' && !is_prose($line);
        my @found = $line =~ /$re/g;
        $matching += $unit eq 'each' ? @found : !!@found;
    }
    return if $matching <= $threshold;
    $total_hits++;
    printf "$yellow%-24s$reset $red%s %s$reset  $cyan%s$reset\n",
        "[$category]", $matching, $noun, $file->{name};
    return;
}

my @files = map { { name => decode('UTF-8', $_), lines => read_lines($_) } } @ARGV;
my @rules = map { chomp; [split /\t/] } <STDIN>;

printf "${bold}Scanning %d file(s) for AI writing patterns...$reset\n\n", scalar @files;
while (my $rule = shift @rules) {
    my ($kind, @fields) = @$rule;
    if ($kind eq 'scan') {
        scan(\@files, @fields);
        next;
    }
    my @counts = (\@fields);
    push @counts, [@{ shift @rules }[1 .. 5]] while @rules && $rules[0][0] eq 'count';
    for my $file (@files) {
        count($file, @$_) for @counts;
    }
}

print "\n", $total_hits
    ? "${bold}Found $total_hits potential AI writing pattern(s).$reset\n"
    : "${bold}No AI writing patterns detected.$reset\n";
exit($total_hits ? 1 : 0);
