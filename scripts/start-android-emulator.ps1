$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
$Toolchains = "E:\.cms-toolchains"
$Sdk = "$Toolchains\android-sdk"
$Adb = "$Sdk\platform-tools\adb.exe"
$Emulator = "$Sdk\emulator\emulator.exe"
$ApkPath = Join-Path $Root "apps\staff-mobile\build\app\outputs\flutter-apk\app-release.apk"

if (!(Test-Path $Emulator)) {
  throw "Không tìm thấy Android Emulator tại $Emulator"
}
if (!(Test-Path $ApkPath)) {
  throw "Không tìm thấy APK tại $ApkPath. Hãy build APK trước theo apps/staff-mobile/README.md"
}

$env:JAVA_HOME = "C:\Program Files\Java\jdk-21"
$env:ANDROID_HOME = $Sdk
$env:ANDROID_SDK_ROOT = $Sdk
$env:ANDROID_USER_HOME = "$Toolchains\android-home"
$env:ANDROID_AVD_HOME = "$Toolchains\android-home\avd"
$env:PATH = "$Toolchains\flutter\bin;$Sdk\cmdline-tools\latest\bin;$Sdk\platform-tools;$env:PATH"

$devicesOutput = & $Adb devices
$alreadyRunning = $devicesOutput | Select-String -Pattern "emulator-\d+\s+device"

if (-not $alreadyRunning) {
  Write-Host "[Android] Đang mở cửa sổ máy ảo cms_pixel_34 (Pixel 6 - Android 14)..."
  Start-Process -FilePath $Emulator -ArgumentList @(
    "-avd", "cms_pixel_34",
    "-no-snapshot",
    "-no-audio",
    "-gpu", "swiftshader_indirect"
  ) | Out-Null

  Write-Host "[Android] Đang chờ máy ảo khởi động xong (khoảng 30-60 giây lần đầu)..."
  & $Adb wait-for-device | Out-Null
  for ($i = 0; $i -lt 90; $i++) {
    $booted = (& $Adb shell getprop sys.boot_completed 2>$null).Trim()
    if ($booted -eq "1") { break }
    Start-Sleep -Seconds 2
  }
  Start-Sleep -Seconds 3
} else {
  Write-Host "[Android] Máy ảo đang chạy sẵn."
}

Write-Host "[Android] Đang cài đặt app-release.apk lên máy ảo..."
$ErrorActionPreference = "Continue"
& $Adb install -r $ApkPath
if ($LASTEXITCODE -ne 0) {
  Write-Host "[Android] Gỡ bản cài đặt cũ (khác chữ ký) và cài lại APK mới..."
  & $Adb uninstall vn.cms.staff_mobile | Out-Null
  & $Adb install -r $ApkPath
  if ($LASTEXITCODE -ne 0) {
    throw "Cài đặt APK thất bại (mã $LASTEXITCODE)."
  }
}
$ErrorActionPreference = "Stop"

Write-Host "[Android] Đang mở ứng dụng CMS Ca làm..."
& $Adb shell am start -n vn.cms.staff_mobile/.MainActivity
if ($LASTEXITCODE -ne 0) {
  throw "Không mở được Activity vn.cms.staff_mobile/.MainActivity"
}

Write-Host ""
Write-Host "============================================================"
Write-Host "  MÁY ẢO ANDROID ĐÃ SẴN SÀNG!"
Write-Host "  - API mặc định trên Emulator : http://10.0.2.2:5000"
Write-Host "  - Bấm biểu tượng bánh răng góc phải để chọn nguồn Wi-Fi mô phỏng:"
Write-Host "    + Khach-Guest (kiểm tra bị từ chối 403)"
Write-Host "    + CMS-Demo / 02:00:00:00:00:01 (vào ca thành công 200)"
Write-Host "  - Tài khoản nhân viên: staff / staff123 (hoặc staff2 / staff123)"
Write-Host "============================================================"
