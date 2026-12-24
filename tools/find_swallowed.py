# Flags '//' comments whose text looks like code (e.g. an edit glued a comment onto the start of the next statement).
# python3 tools/find_swallowed.py DIR [--baseline FILE]: with a baseline (the known harmless ones, by file and text, not line)
# it fails on any new one. Add a line to the baseline only for a comment you have read and know to be prose.
import re,sys,glob,os
pat=re.compile(r"(const |let |function |=>|\)\{|;\s*[A-Za-z_$][\w$.]*\s*[=(])")
bad=0
known=set()
if '--baseline' in sys.argv:
    b=sys.argv[sys.argv.index('--baseline')+1]
    if os.path.exists(b): known={l.rstrip('\n') for l in open(b) if l.strip()}
for f in glob.glob(sys.argv[1]+'/**/*.js',recursive=True):
    for n,line in enumerate(open(f),1):
        i=0;q=None
        while i<len(line):                      # find '//' outside of strings/regex-free code
            ch=line[i]
            if q:
                if ch=='\\':i+=2;continue
                if ch==q:q=None
            elif ch in '\'"`':q=ch
            elif line.startswith('//',i) and (i==0 or line[i-1]!=':'):
                c=line[i+2:]
                if pat.search(c):
                    key=f"{f}: {c.strip()[:110]}"
                    if key not in known:print(f"{f}:{n}: {c.strip()[:110]}");bad+=1
                break
            i+=1
print('suspicious:',bad)
if '--baseline' in sys.argv and bad: sys.exit(1)
