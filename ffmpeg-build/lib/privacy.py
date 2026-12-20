"""Create a manifest per framework for local files in the app container."""
from pathlib import Path
import plistlib
import subprocess
import sys


def manifest(imports):
    symbols = {line.split()[-1].lstrip('_').split('$')[0]
               for line in imports.splitlines() if line.strip()}
    reasons = []
    if symbols & {'stat', 'fstat', 'lstat', 'fstatat', 'getattrlist',
                  'getattrlistbulk', 'fgetattrlist', 'getattrlistat'}:
        reasons.append(dict(NSPrivacyAccessedAPIType='NSPrivacyAccessedAPICategoryFileTimestamp',
                            NSPrivacyAccessedAPITypeReasons=['C617.1']))
    if symbols & {'mach_absolute_time', 'systemUptime'}:
        reasons.append(dict(NSPrivacyAccessedAPIType='NSPrivacyAccessedAPICategorySystemBootTime',
                            NSPrivacyAccessedAPITypeReasons=['35F9.1']))
    review = symbols & {'statfs', 'fstatfs', 'statvfs', 'fstatvfs', 'getfsstat',
                        'OBJC_CLASS_$_NSUserDefaults', 'activeInputModes'}
    if review:
        raise ValueError(f'Review required for new privacy API imports: {sorted(review)}')
    return dict(NSPrivacyTracking=False, NSPrivacyCollectedDataTypes=[],
                NSPrivacyAccessedAPITypes=reasons)


if __name__ == '__main__':
    binary = Path(sys.argv[1])
    data = manifest(subprocess.check_output(['nm', '-arch', 'all', '-uj', binary], text=True))
    out = binary.parent/'PrivacyInfo.xcprivacy'
    out.write_bytes(plistlib.dumps(data))
    print(out, data['NSPrivacyAccessedAPITypes'])
