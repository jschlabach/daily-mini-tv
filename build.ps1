# Builds build\dailymini.apk with the Android SDK command line tools. No Gradle needed. Windows PowerShell.
# Example: .\build.ps1 -Jdk "C:\Program Files\Java\jdk-17"
param(
    [string]$Sdk = $(if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { "$env:LOCALAPPDATA\Android\Sdk" }),
    [string]$Jdk = $env:JAVA_HOME,
    [string]$Keystore = "$env:USERPROFILE\.android\debug.keystore",
    [string]$StorePass = "android"
)
$ErrorActionPreference = "Stop"
$proj = $PSScriptRoot
if (-not $Jdk) { throw "Set JAVA_HOME or pass -Jdk (JDK 17)" }
$bt = (Get-ChildItem "$Sdk\build-tools" | Sort-Object { [version]($_.Name -replace '-.*') } | Select-Object -Last 1).FullName
$jar = Get-ChildItem "$Sdk\platforms\*\android.jar" | Sort-Object { [double](($_.Directory.Name -replace 'android-') -replace '[^0-9.].*') } | Select-Object -Last 1 -ExpandProperty FullName
$env:JAVA_HOME = $Jdk; $env:PATH = "$Jdk\bin;$env:PATH"
if (-not (Test-Path $Keystore)) {
    New-Item -ItemType Directory -Force (Split-Path $Keystore) | Out-Null
    & "$Jdk\bin\keytool.exe" -genkeypair -keystore $Keystore -storepass $StorePass -keypass $StorePass -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US"
}
$b = "$proj\build"
function Check($what) { if ($LASTEXITCODE -ne 0) { throw "$what failed" } }
if (Test-Path $b) { Remove-Item -Recurse -Force $b }
New-Item -ItemType Directory -Force "$b\gen","$b\obj","$b\dex" | Out-Null
& "$bt\aapt2.exe" compile --dir "$proj\res" -o "$b\res.zip"; Check aapt2-compile
& "$bt\aapt2.exe" link -o "$b\unsigned.apk" -I $jar --manifest "$proj\AndroidManifest.xml" -A "$proj\assets" --java "$b\gen" --min-sdk-version 26 --target-sdk-version 34 "$b\res.zip"; Check aapt2-link
$java = @(Get-ChildItem -Recurse -Filter *.java "$b\gen","$proj\src" | % FullName)
& "$Jdk\bin\javac.exe" -nowarn -encoding UTF-8 -source 11 -target 11 -classpath $jar -d "$b\obj" $java; Check javac
$cls = @(Get-ChildItem -Recurse -Filter *.class "$b\obj" | % FullName)
& "$bt\d8.bat" --lib $jar --min-api 26 --output "$b\dex" $cls; Check d8
Push-Location "$b\dex"; & "$bt\aapt.exe" add "$b\unsigned.apk" classes.dex | Out-Null; Pop-Location; Check aapt-add
& "$bt\zipalign.exe" -f -p 4 "$b\unsigned.apk" "$b\aligned.apk"; Check zipalign
& "$bt\apksigner.bat" sign --ks $Keystore --ks-pass "pass:$StorePass" --out "$b\dailymini.apk" "$b\aligned.apk"; Check apksigner
Write-Host "OK $b\dailymini.apk $((Get-Item "$b\dailymini.apk").Length) bytes"
