"""Apply the n9.1 embedding changes to private copies in the build tree."""
from pathlib import Path
import re, shutil

root = Path('fftools')
root.mkdir(exist_ok=True)
shutil.copyfile(Path(__file__).with_name('rnff.h'), root/'rnff.h')
for src in Path('src/fftools').glob('*.c'):
    if src.stem in ('ffprobe','ffplay'):
        continue
    s = src.read_text()
    s = s.replace('getenv_utf8("FFREPORT")', "NULL").replace("if (env || idx) {", "if (0) {")
    # Keep file output intact. Route informational CLI output via av_log.
    s = re.sub(r'\b(?:printf\(|fprintf\(\s*(?:stderr|stdout),)', 'av_log(NULL, AV_LOG_INFO, ', s)
    s = s.replace('av_log_set_callback(log_callback_help);', '(void)0;')
    if src.name == 'opt_common.c':
        for option in ('report','max_alloc','cpuflags','cpucount'):
            pattern = r'(int opt_' + option + r'\([^)]*\)\s*\{)'
            s, count = re.subn(pattern, r'\1\n    return AVERROR(EINVAL);', s)
            assert count == 1, option
    if src.name == 'ffmpeg_opt.c':
        defaults = s[s.index('float dts_delta_threshold'):s.index('// this struct is passed')]
        assignments = re.findall(r'^(?:static )?(?:int|int64_t|float) (\w+)\s*=\s*(.*?);', defaults,re.M)
        assert len(assignments) >= 25
        s += '\nvoid rnff_reset_options(void);\nvoid rnff_reset_options(void) {\n'
        for k,v in assignments:
            s += f'    {k} = {v};\n'
        s += '    filter_hw_device = NULL; stdin_interaction = 0;\n}\n'
        s = s.replace('term_init();','(void)0;').replace('signal(SIGINT, SIG_DFL);','(void)0;')
    if src.name == 'ffmpeg.c':
        # Android owns the app Binder pool. The CLI tries to shrink it and aborts.
        binder_init = "android_binder_threadpool_init_if_required();"
        if s.count(binder_init) != 1:
            raise RuntimeError("Review Android Binder initialization in fftools")
        s = s.replace(binder_init, "(void)0;")
        a = s.index('static void\nsigterm_handler(')
        b = s.index('/* read a key without blocking */', a)
        s = s[:a] + 'void term_init(void) {}\n' + s[b:]
        s = s.replace('setvbuf(stderr,NULL,_IONBF,0);','')
        s = s.replace('static volatile int received_nb_signals = 0;', '''#include "rnff.h"
void rnff_reset_options(void);
static RNFFCallbacks hooks;
static int64_t report_time;
static int first_report;
const char rnff_license[] __attribute__((used)) = FFMPEG_LICENSE;
#define received_nb_signals (hooks.cancelled(hooks.context) ? 2 : 0)''')
        s = s.replace('while (!sch_wait(sch, stats_period,', 'while (!sch_wait(sch, FFMIN(stats_period, 250000),')
        s = s.replace('static int64_t last_time = -1;', 'double frames = 0, rate = 0;').replace('static int first_report = 1;', '')
        a,b = s.index('static void print_report'),s.index('static int64_t last_time;')
        s = s[:a]+s[a:b].replace('last_time','report_time')+s[b:]
        s = s.replace('fps = t > 1','frames = frame_number; rate = fps = t > 1')
        s = s.replace('if (total_size < 0) av_bprintf', '''if (hooks.progress)
        hooks.progress(hooks.context, frames, rate, pts == AV_NOPTS_VALUE ? 0 : pts,
                       total_size, bitrate, speed);
    if (total_size < 0) av_bprintf''',1)
        s = s.replace('int main(int argc, char **argv)\n{','''int rnff_execute(int argc, char **argv, RNFFCallbacks callbacks)
{
    int old_flags = av_log_get_flags(), old_level = av_log_get_level();
    hooks = callbacks;
    rnff_reset_options();
    hide_banner = 0;
    nb_decoders = nb_input_files = nb_output_files = nb_filtergraphs = 0;
    nb_output_dumped = transcode_init_done = ffmpeg_exited = 0;
    copy_ts_first_pts = AV_NOPTS_VALUE;
    report_time = -1;
    first_report = 1;
    vstats_file = NULL;
    for (int i = 1; i < argc; ++i) {
        if (!strncmp(argv[i], "-stdin", 6) || !strcmp(argv[i], "-progress") || !strcmp(argv[i], "-report") ||
            !strcmp(argv[i], "-cpuflags") || !strcmp(argv[i], "-cpucount") ||
            !strcmp(argv[i], "-max_alloc")) return 1;
    }''')
        s = s.replace('ffmpeg_cleanup(ret);','''ffmpeg_cleanup(ret);
    if (progress_avio) avio_closep(&progress_avio);
    av_log_set_flags(old_flags);
    av_log_set_level(old_level);
    if (received_nb_signals) ret = 255;''')
        assert 'int rnff_execute(' in s
    if s != src.read_text():
        s = "/* Modified by react-native-media-forge-ffmpeg on 2026-12-22 for embedded execution. */\n" + s
    out = root/src.name
    if not out.exists() or out.read_text() != s:
        out.write_text(s)
