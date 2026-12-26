param([switch]$SelfTest, [string]$ReadyEvent)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
function Save-ShijuSetting([string]$value,[bool]$enable) {
    $info = New-Object System.Diagnostics.ProcessStartInfo
    $info.FileName = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
    $info.WorkingDirectory = $PSScriptRoot
    $info.Arguments = 'setup-bailian.mjs --from-dialog'
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardInput = $true
    $info.RedirectStandardError = $true
    $info.StandardErrorEncoding = [Text.Encoding]::UTF8
    $child = [Diagnostics.Process]::Start($info)
    try {
        $json = ConvertTo-Json -InputObject @{key=$value;enable=$enable} -Compress
        $bytes = [Text.Encoding]::UTF8.GetBytes($json)
        $child.StandardInput.BaseStream.Write($bytes,0,$bytes.Length)
        $child.StandardInput.Close()
        if (!$child.WaitForExit(8000)) { $child.Kill(); return '保存超时，请重新检查本机设置。' }
        if ($child.ExitCode -ne 0) {
            $msg=$child.StandardError.ReadToEnd().Trim()
            if ($msg -match '^(每日上限应为|本机配置格式异常|设置已变更|无法读写本机配置|密钥可能粘贴了两次)') {return $msg}
            return '保存失败，请检查密钥格式和 Node.js 安装。'
        }
    } finally { $child.Dispose() }
}
$form = New-Object Windows.Forms.Form
$form.Text='识局 · 百炼密钥配置（新版）'
$form.Font=New-Object Drawing.Font('Microsoft YaHei UI',10)
$form.ClientSize=New-Object Drawing.Size(560,312)
$form.StartPosition='CenterScreen'
$form.FormBorderStyle='FixedDialog'
$form.MaximizeBox=$false
$form.AutoScaleMode='Dpi'
$form.BackColor=[Drawing.Color]::White
function Add-ShijuControl($kind,$label,$x,$y,$width,$height) {
    $c=New-Object ('Windows.Forms.'+$kind)
    $c.SetBounds($x,$y,$width,$height)
    $c.Text=$label
    $form.Controls.Add($c)
    return $c
}
$title=Add-ShijuControl Label '百炼 API Key  ·  华北 2（北京）' 24 20 512 32
$title.Font=New-Object Drawing.Font('Microsoft YaHei UI',13,[Drawing.FontStyle]::Bold)
$hint=Add-ShijuControl Label '请从百炼复制完整密钥，在下方按 Ctrl + V 粘贴一次。' 24 61 512 26
$box=Add-ShijuControl TextBox '' 24 91 422 32
$box.UseSystemPasswordChar=$true
$box.ShortcutsEnabled=$true
$box.Font=New-Object Drawing.Font('Segoe UI',13)
$clear=Add-ShijuControl Button '清空' 456 90 80 33
$status=Add-ShijuControl Label '' 24 133 514 44
$enable=Add-ShijuControl CheckBox '同时启用付费模型（按量计费）' 24 180 507 26
$note=Add-ShijuControl Label '本次保存不会发送模型请求。启用后需重启多模型预览。' 24 210 512 32
$cancel=Add-ShijuControl Button '取消' 260 254 100 38
$save=Add-ShijuControl Button '仅保存到本机' 370 254 166 38
$save.BackColor=[Drawing.Color]::FromArgb(30,86,71)
$save.ForeColor=[Drawing.Color]::White
$save.FlatStyle='Flat'
function Update-ShijuStatus {
    $s=$box.Text -replace '^[\s\u200B-\u200D\uFEFF]+|[\s\u200B-\u200D\uFEFF]+$',''
    $s=$s -replace '^(?:DASHSCOPE_API_KEY[ \t]*=[ \t]*|Bearer[ \t]+)',''
    $s=($s -replace '^(["''])([^\r\n]+)\1$','$2').Trim()
    $save.Enabled=$false
    $status.ForeColor=[Drawing.Color]::Firebrick
    if (!$s) { $status.Text='等待粘贴'; $status.ForeColor=[Drawing.Color]::DimGray }
    elseif ($s -match '[*•…]|\.\.\.') { $status.Text='这是隐藏过的密钥。请复制创建成功时的完整值。' }
    elseif (!$s.StartsWith('sk-')) { $status.Text='没有 sk- 前缀。请回到百炼创建成功的弹窗，点击密钥旁的复制按钮。' }
    elseif ($s.StartsWith('sk-sp-')) { $status.Text='这是套餐专用密钥，请使用百炼按量付费 API Key。' }
    elseif ($s.IndexOf('sk-',3) -ge 0) { $status.Text='检测到多个密钥前缀。请清空后只粘贴一次。' }
    elseif ($s -cnotmatch '^sk-[A-Za-z0-9._~+/-]+={0,2}$' -or $s.Length -gt 512) { $status.Text='含空格、额外文字或不支持的字符。请使用密钥旁的复制按钮。' }
    elseif ($s.Length -lt 15) { $status.Text='内容过短。请检查是否复制完整。' }
    else {
        $status.ForeColor=[Drawing.Color]::DarkGreen
        $status.Text='格式检查通过。尚未联网验证。'
        $save.Enabled=$true
    }
}
$box.Add_TextChanged({ Update-ShijuStatus })
$clear.Add_Click({ $box.Clear(); [void]$box.Focus() })
$enable.Add_CheckedChanged({ if ($enable.Checked) {$save.Text='保存并启用付费模型'} else {$save.Text='仅保存到本机'} })
$cancel.Add_Click({ $form.Close() })
$save.Add_Click({
    if (!$save.Enabled -or $SelfTest) { return }
    $save.Enabled=$false
    try { $problem=Save-ShijuSetting $box.Text.Trim() $enable.Checked }
    catch { $problem='无法启动本机保存程序。请检查 Node.js 和文件权限。' }
    if ($problem) {
        $status.ForeColor=[Drawing.Color]::Firebrick
        $status.Text=$problem
        $save.Enabled=$true
        return
    }
    $box.Clear()
    $box.Enabled=$false
    $enable.Enabled=$false
    $clear.Enabled=$false
    $status.ForeColor=[Drawing.Color]::DarkGreen
    $status.Text=if ($enable.Checked) {'已保存并启用。重启多模型预览后生效。'} else {'已保存到本机。百炼付费调用已关闭。'}
    $cancel.Text='完成'
    [void]$cancel.Focus()
})
Update-ShijuStatus
if ($SelfTest) {
    if ($save.Enabled -or $enable.Checked -or !$box.UseSystemPasswordChar) {throw 'Initial state failed'}
    $fake='sk-simulated-test-key'
    foreach ($v in @('','sk-******','invalid','sk-sp-simulated-test-key','sk-short','sk-simulated-test-key note',($fake+$fake))) {
        $box.Text=$v
        if ($save.Enabled) {throw 'Invalid value accepted'}
    }
    foreach ($v in @($fake,('DASHSCOPE_API_KEY="'+$fake+'"'),('Bearer '+$fake),([string][char]8203+$fake),'sk-simulated.test-key+/==')) {
        $box.Text=$v
        if (!$save.Enabled) {throw 'Valid format rejected'}
    }
    $form.Dispose()
    Write-Output 'Dialog self-test passed'
    exit 0
}
$form.Add_Shown({
    $form.BringToFront()
    $form.Activate()
    [void]$box.Focus()
    if ($ReadyEvent -and $form.Visible -and $form.IsHandleCreated) {
        try {
            $notice=[Threading.EventWaitHandle]::OpenExisting($ReadyEvent)
            [void]$notice.Set()
            $notice.Dispose()
        } catch { }
    }
})
[Windows.Forms.Application]::Run($form)
$form.Dispose()
