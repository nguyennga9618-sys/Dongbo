$roots = @(
    'HKLM:\SOFTWARE\Fortinet\FortiClient\Sslvpn',
    'HKLM:\SOFTWARE\Fortinet\FortiClient\FA_SSLVPN',
    'HKLM:\SOFTWARE\Fortinet\FortiClient\FA_VPN'
)
foreach ($root in $roots) {
    Write-Output "ROOT $root"
    Get-ChildItem $root -Recurse -ErrorAction SilentlyContinue | ForEach-Object {
        $item = $_
        $props = Get-ItemProperty $item.PSPath -ErrorAction SilentlyContinue
        foreach ($prop in $props.PSObject.Properties) {
            if ($prop.Name -match '^(PS|Cim)') { continue }
            $val = [string]$prop.Value
            if ($prop.Name -match 'dns|server|ip' -or $val -match '\d+\.\d+\.\d+\.\d+') {
                if ($prop.Name -match 'pass|pwd|user|token|cookie') { continue }
                Write-Output ("{0} | {1} = {2}" -f $item.PSChildName, $prop.Name, $val)
            }
        }
    }
}
