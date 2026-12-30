"""本地教师工具。Python 3.9+ 标准库。请勿把含个人信息的文件交给在线模型。"""
import argparse, csv, io, zipfile, re, json, os, stat
from pathlib import Path, PurePosixPath
from xml.etree import ElementTree as ET
from collections import Counter

BASE=Path(__file__).resolve().parent
FIELDS=['轮次','匿名ID','提问原文','是否含附件','附件类型','字数','附件文件名','来源复核']
SID=re.compile(r'Stu_[0-9]{3,6}$')
ID=re.compile(r'(?<![0-9])([0-9]{7,15})(?![0-9])')
PERSON=r'[一-龥·]{2,8}'
def table(path):
    with path.open(encoding='utf-8-sig',newline='') as f:
        return list(csv.DictReader(f))
def write(path,fields,rows):
    path.parent.mkdir(parents=True,exist_ok=True)
    with path.open('x',encoding='utf-8-sig',newline='') as f:
        w=csv.DictWriter(f,fields,extrasaction='ignore')
        w.writeheader()
        w.writerows(rows)
def entries(z,limit):
    if len(z.infolist())>6000 or sum(i.file_size for i in z.infolist())>limit:
        raise ValueError('压缩包超过处理上限，请按轮次拆分')
    return [i for i in z.infolist() if not i.is_dir() and not i.filename.startswith('__MACOSX/')]
def fname(i):
    if i.flag_bits&0x800:return i.filename
    try:return i.filename.encode('cp437').decode('gb18030')
    except UnicodeError:return i.filename
def docx(blob):
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        files=entries(z,64*1024**2)
        xml=z.read('word/document.xml')
        if len(xml)>8*1024**2 or b'<!DOCTYPE' in xml.upper():raise ValueError('文档格式超限')
        root=ET.fromstring(xml)
        ns='{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
        lines=[''.join(t.text or '' for t in p.iter(ns+'t')).strip() for p in root.iter(ns+'p')]
        return lines,[Path(i.filename).suffix.lower() for i in files if i.filename.startswith('word/media/')]
def identify(path):
    for part in reversed(path.parts[:-1]):
        match=re.fullmatch(r'(?:.*?[-_ ])?('+PERSON+r')[-_ ]+(\d{7,15})',part)
        if match:return match[2],match[1],part
    return None
def scrub(s,aliases):
    for key in sorted(aliases,key=len,reverse=True):
        s=s.replace(key,aliases[key])
    s=re.sub(r'[\w.+-]+@[\w.-]+|https?://\S+|(?:姓名|学号|邮箱|电话|微信|QQ|班级)[：: ]*\S+|(?<!\d)\d{7,}(?:[Xx])?','[已隐去]',s)
    return s.strip()
def extract(args):
    out=args.workspace/'02_cleaned_data'
    out.mkdir(parents=True,exist_ok=True)
    target=out/(args.round+'_cleaned.csv')
    if target.exists():raise ValueError('该轮文件已存在，换一个轮次名或先备份移走旧文件')
    mapping=out/'private_id_map.csv'
    known=table(mapping) if mapping.exists() else []
    if mapping.exists():
        with mapping.open(encoding='utf-8-sig',newline='') as f:
            if next(csv.reader(f),[])!=['学号','姓名','匿名ID']:
                raise ValueError('现有身份表格式不同，已停止。请指定独立工作目录。')
    people={r['学号']:r for r in known}
    if any(not SID.fullmatch(r['匿名ID']) for r in known) or len(people)!=len(known) or len({r['匿名ID'] for r in known})!=len(known):
        raise ValueError('请先在本地核对身份表')
    serial=max([int(r['匿名ID'][4:]) for r in known]+[0])
    docs=[]; extras={};ignored=0
    with zipfile.ZipFile(args.input) as z:
        for item in entries(z,384*1024**2):
            path=PurePosixPath(fname(item).replace('\\','/'))
            if path.name.startswith('~$'):continue
            who=identify(path)
            if not who:
                ignored+=1
                continue
            num,name,part=who
            if num not in people:
                serial+=1
                people[num]={'学号':num,'姓名':name,'匿名ID':f'Stu_{serial:03d}'}
            elif people[num]['姓名']!=name:raise ValueError('同一学号存在姓名冲突，请在本地复核')
            if path.suffix.lower()=='.docx' and '附件' not in path.parts:
                docs.append((num,item))
            else:
                extras.setdefault(num,[]).append(path.suffix.lower())
        if not docs:raise ValueError('未找到符合「日期-姓名-学号/作业.docx」结构的文档')
        common=Counter(p['姓名'] for p in people.values())
        aliases={k:p['匿名ID'] for k,p in people.items()}
        aliases.update({p['姓名']:p['匿名ID'] if common[p['姓名']]==1 else '[同名已隐去]' for p in people.values()})
        result=[]
        for num,item in docs:
            try:
                lines,images=docx(z.read(item))
            except (KeyError,ET.ParseError,zipfile.BadZipFile,ValueError):
                ignored+=1
                continue
            extra=images+extras.get(num,[])
            exts=[x if re.fullmatch(r'\.[a-z0-9]{1,7}',x) else '.other' for x in extra]
            sid=people[num]['匿名ID']
            for line in lines:
                text=scrub(line,aliases)
                if not text or re.fullmatch(r'(?:Stu_\d+|\[已隐去\]|[ \d，。：:、.-])+',text):continue
                text=re.sub(r'^[=+@-]',lambda m:"'"+m[0],text)
                flags=[]
                if any(x in ['.png','.jpg','.jpeg','.webp'] for x in exts):flags.append('图片待核')
                if len(text)>400 or re.search('作为.*模型|以下是|AI回答|ChatGPT',text,re.I):flags.append('来源待核')
                result.append(dict(zip(FIELDS,[args.round,sid,text,'是' if exts else '否',' '.join(sorted(set(exts))),len(text),
                    ' '.join(f'附件{i+1}{e}' for i,e in enumerate(exts)),' '.join(flags)])))
    if not result:raise ValueError('没有可分析的正文段落，图片请线下核验')
    # 不写出原附件名、所在路径和原文档。身份映射仅留在教师工作区。
    if len(people)>len(known):
        temp=mapping.with_suffix('.pending')
        write(temp,['学号','姓名','匿名ID'],people.values())
        os.replace(temp,mapping)
        if os.name!='nt':mapping.chmod(stat.S_IRUSR|stat.S_IWUSR)
    write(target,FIELDS,result)
    print(f'输出 {len(result)} 个正文段落，跳过 {ignored} 个未识别或异常文件。请先人工复核脱敏、题目切分和附件，再使用 CSV。')
def report(args):
    import base64
    rows=[]
    for p in args.sources:
        if p.name.startswith('private_id_map') or p.suffix.lower() not in ('.csv','.json'):raise ValueError('只允许已复核的匿名 CSV 或 JSON')
        values=table(p) if p.suffix.lower()=='.csv' else json.loads(p.read_text(encoding='utf-8-sig'))
        if isinstance(values,dict):values=values.get('questions')
        if not isinstance(values,list) or not values:raise ValueError('缺少问题记录')
        for row in values:
            if not isinstance(row,dict) or not SID.fullmatch(str(row.get('匿名ID',''))) or not row.get('提问原文'):
                raise ValueError('缺失匿名编号或问题')
            obj={k:row[k] for k in FIELDS+['等级','节点','引路','理由','素材','复核'] if k in row}
            if re.search(r'@|https?://|\d{9,}|学号|姓名|电话|微信',str(obj)):raise ValueError('可能有个人信息，请先复核')
            rows.append(obj)
    html=(BASE/'index.html').read_text(encoding='utf8')
    for name in ['data.js','engine.js','ui.js']:
        html=html.replace('<script src="'+name+'"></script>','<script>'+(BASE/name).read_text(encoding='utf8')+'</script>')
    html=html.replace('<link rel="stylesheet" href="style.css">','<style>'+(BASE/'style.css').read_text(encoding='utf8')+'</style>')
    img='data:image/png;base64,'+base64.b64encode((BASE/'world.png').read_bytes()).decode()
    html=html.replace('src="world.png"','src="'+img+'"')
    if len(args.sources)==1 and args.sources[0].name=='sample.csv':
        html=html.replace("initial?'本地报告'","initial?'模拟数据'")
    html=html.replace('/*LOCAL_DATA*/null',json.dumps(rows,ensure_ascii=False).replace('<',r'\u003c').replace('>',r'\u003e'))
    html=html.replace('href="../index.html"','href="https://cau-biochem.github.io/biochem-teaching-agent/"')
    if args.output.suffix.lower()!='.html':raise ValueError('请输出 HTML 文件')
    args.output.parent.mkdir(parents=True,exist_ok=True)
    with args.output.open('x',encoding='utf8') as f:f.write(html)
    print('已在本地生成独立交互报告，包含匿名问题，请仅供授权教师使用。')
if __name__=='__main__':
    parser=argparse.ArgumentParser()
    sub=parser.add_subparsers(dest='cmd',required=True)
    a=sub.add_parser('clean')
    a.add_argument('input',type=Path)
    a.add_argument('--round',required=True)
    a.add_argument('--workspace',type=Path,default=Path('教师工作区'))
    b=sub.add_parser('report')
    b.add_argument('sources',type=Path,nargs='+')
    b.add_argument('--output',required=True,type=Path)
    args=parser.parse_args()
    if args.cmd=='clean':
        if not re.fullmatch(r'[\w-]{1,24}',args.round):parser.error('轮次请使用日期、数字或文字')
        extract(args)
    else: report(args)

