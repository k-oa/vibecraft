# Flags '//' comments whose text looks like code (e.g. an edit glued a comment onto the start of the next statement).
import re,sys,glob
pat=re.compile(r"(const |let |function |=>|\)\{|;\s*[A-Za-z_$][\w$.]*\s*[=(])")
bad=0
for f in glob.glob(sys.argv[1]+'/**/*.js',recursive=True):
    if 'placeholder' in f:continue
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
                if pat.search(c):print(f"{f}:{n}: {c.strip()[:110]}");bad+=1
                break
            i+=1
print('suspicious:',bad)
