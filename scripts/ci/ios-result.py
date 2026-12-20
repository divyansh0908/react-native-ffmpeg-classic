"""Read the example's successful smoke result for this simulator launch only."""
import json
import plistlib
import sys

try:
    with open(sys.argv[1], 'rb') as f:
        report = json.loads(plistlib.load(f)['RNFFTestResult'])
    if report['nonce'] != sys.argv[2]:
        sys.exit(1)
    print('RNFF_BUILD_INFO', json.dumps(report['info']))
    print('RNFF_ENGINE_OK')
except (OSError, ValueError, KeyError, TypeError, plistlib.InvalidFileException):
    sys.exit(1)
