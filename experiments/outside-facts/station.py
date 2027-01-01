"""Runs a program on a window station of its own, whose clipboard is its own, and ends all of it with this process.

    python station.py <seconds> <program> <arguments...>

The clipboard belongs to the window station, so a program on a private desktop shares the user's; on a station of its own it does not.
Exits 90 with a line when the station cannot be made or is the user's, and starts nothing then; 91 when the program ran out of time.
"""
import ctypes
import msvcrt
import os
import subprocess
import sys
from ctypes import wintypes as w

user = ctypes.WinDLL("user32", use_last_error=True)
kernel = ctypes.WinDLL("kernel32", use_last_error=True)
H = ctypes.c_void_p
for lib, name, res, args in [
    (user, "CreateWindowStationW", H, [w.LPCWSTR, w.DWORD, w.DWORD, H]), (user, "GetProcessWindowStation", H, []), (user, "SetProcessWindowStation", w.BOOL, [H]),
    (user, "CreateDesktopW", H, [w.LPCWSTR, H, H, w.DWORD, w.DWORD, H]), (user, "GetUserObjectInformationW", w.BOOL, [H, ctypes.c_int, H, w.DWORD, ctypes.POINTER(w.DWORD)]),
    (user, "GetClipboardSequenceNumber", w.DWORD, []),
    (kernel, "CreateMutexW", H, [H, w.BOOL, w.LPCWSTR]), (kernel, "WaitForSingleObject", w.DWORD, [H, w.DWORD]),
    (kernel, "CreateJobObjectW", H, [H, w.LPCWSTR]), (kernel, "SetInformationJobObject", w.BOOL, [H, ctypes.c_int, H, w.DWORD]), (kernel, "AssignProcessToJobObject", w.BOOL, [H, H]), (kernel, "GetCurrentProcess", H, []),
]:
    f = getattr(lib, name)
    f.restype, f.argtypes = res, args


def name_of(h):
    buf, need = ctypes.create_unicode_buffer(256), w.DWORD()
    user.GetUserObjectInformationW(h, 2, buf, 512, ctypes.byref(need))
    return buf.value


def stop(text):
    print(f"station: {text} (error {ctypes.get_last_error()})", flush=True)
    sys.exit(90)


ALL = 0x10000000
# one at a time: every station with no name is the same one. Windows lets the next one in when this process ends
turn = kernel.CreateMutexW(None, False, "Local\\tblaunch-station")
if not turn or kernel.WaitForSingleObject(turn, 600000) not in (0, 0x80):
    stop("the station was not free in 10 minutes")
was = name_of(user.GetProcessWindowStation())
users = user.GetClipboardSequenceNumber()
# with no name Windows gives it one; a name of ours needs an administrator
station = user.CreateWindowStationW(None, 0, ALL, None)
if not station or not user.SetProcessWindowStation(station):
    stop("no window station of our own")
mine = name_of(station)
if mine.lower() in ("winsta0", was.lower()):
    stop(f"the station is the user's, {mine}")
# Windows gives every station with no name in a logon session the same one, and it can outlive a run with its clipboard: what an earlier run
# of this left there is emptied, and anything else is left alone, unshown, with nothing started
LEFT_BY_US = {"SYSTEM", "Module Star", "console", "console ", "shadow", "by", "Startup.twin", "frame words", "frame api", "panel words", "panel api"}
user.OpenClipboard.argtypes, user.GetClipboardData.restype, user.GetClipboardData.argtypes = [H], H, [w.UINT]
kernel.GlobalLock.restype, kernel.GlobalLock.argtypes, kernel.GlobalUnlock.argtypes = H, [H], [H]
if user.CountClipboardFormats():
    if not user.OpenClipboard(None):
        stop("the station's clipboard is in use")
    held = user.GetClipboardData(13)
    at = kernel.GlobalLock(held) if held else None
    ours = bool(at) and ctypes.wstring_at(at) in LEFT_BY_US
    if at:
        kernel.GlobalUnlock(held)
    if ours:
        user.EmptyClipboard()
    user.CloseClipboard()
    if not ours:
        stop("the station's clipboard holds something that is not of this test's")
desktop = user.CreateDesktopW("tblaunch-facts", None, None, 0, ALL, None)
if not desktop:
    stop("no desktop on the station")


class Limits(ctypes.Structure):
    _fields_ = [("a", ctypes.c_int64 * 2), ("flags", w.DWORD), ("b", ctypes.c_size_t * 2), ("c", w.DWORD), ("d", ctypes.c_size_t), ("e", w.DWORD * 2), ("io", ctypes.c_uint64 * 6), ("m", ctypes.c_size_t * 4)]


job = kernel.CreateJobObjectW(None, None)
limits = Limits(flags=0x2000)
if not job or not kernel.SetInformationJobObject(job, 9, ctypes.byref(limits), ctypes.sizeof(limits)) or not kernel.AssignProcessToJobObject(job, kernel.GetCurrentProcess()):
    stop("no job that ends the program with this process")
start = subprocess.STARTUPINFO()
info = {"station": mine, "was": was}
print(f"station: {info}", flush=True)


# subprocess has no lpDesktop, so CreateProcessW itself
class SI(ctypes.Structure):
    _fields_ = [("cb", w.DWORD), ("r", w.LPWSTR), ("desktop", w.LPWSTR), ("title", w.LPWSTR), ("n", w.DWORD * 7), ("flags", w.DWORD), ("show", w.WORD), ("cr2", w.WORD), ("r2", H), ("i", H), ("o", H), ("e", H)]


class PI(ctypes.Structure):
    _fields_ = [("p", H), ("t", H), ("pid", w.DWORD), ("tid", w.DWORD)]


kernel.CreateProcessW.argtypes = [w.LPCWSTR, w.LPWSTR, H, H, w.BOOL, w.DWORD, H, w.LPCWSTR, H, H]
kernel.WaitForSingleObject.argtypes = [H, w.DWORD]
kernel.GetExitCodeProcess.argtypes = [H, ctypes.POINTER(w.DWORD)]
out = [msvcrt.get_osfhandle(n) for n in (1, 2)]
for h in out:
    os.set_handle_inheritable(h, True)
si, pi = SI(cb=ctypes.sizeof(SI), desktop=f"{mine}\\tblaunch-facts", flags=0x100, o=out[0], e=out[1]), PI()
line = ctypes.create_unicode_buffer(subprocess.list2cmdline(sys.argv[2:]))
if not kernel.CreateProcessW(None, line, None, None, True, 0x08000000, None, None, ctypes.byref(si), ctypes.byref(pi)):
    stop("the program did not start")
waited = kernel.WaitForSingleObject(pi.p, int(float(sys.argv[1]) * 1000))
code = w.DWORD()
kernel.GetExitCodeProcess(pi.p, ctypes.byref(code))
print(f"station: clipboard changes on it {user.GetClipboardSequenceNumber()}; exit {'none in time' if waited else code.value}", flush=True)
sys.exit(91 if waited else code.value & 0xFF)
