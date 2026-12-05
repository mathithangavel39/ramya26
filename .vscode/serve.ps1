$ErrorActionPreference = 'Stop'
$port = 8080
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$files = @{
    '/' = 'index.html'
    '/index.html' = 'index.html'
    '/style.css' = 'style.css'
    '/script.js' = 'script.js'
    '/firebase-config.js' = 'firebase-config.js'
    '/kalla-nikkiriye_99Co0aPI (1).mp3' = 'kalla-nikkiriye_99Co0aPI (1).mp3'
    '/collage-background.png' = 'collage-background.png'
    '/birthday-collage.png' = 'birthday-collage.png'
    '/hands-collage.png' = 'hands-collage.png'
    '/end-of-era.mp4' = 'end-of-era.mp4'
    '/end-of-era-audio.mp3' = 'end-of-era-audio.mp3'
    '/priority-video.mp4' = 'priority-video.mp4'
    '/priority-video-audio.mp3' = 'priority-video-audio.mp3'
    '/always-by-your-side.mp4' = 'always-by-your-side.mp4'
    '/always-by-your-side-audio.mp3' = 'always-by-your-side-audio.mp3'
    '/never-letting-go.mp4' = 'never-letting-go.mp4'
    '/never-letting-go-audio.mp3' = 'never-letting-go-audio.mp3'
    '/never-letting-go-5.mp4' = 'never-letting-go-5.mp4'
    '/never-letting-go-5-audio.mp3' = 'never-letting-go-5-audio.mp3'
    '/dont-want-to-lose-u.mp4' = 'dont-want-to-lose-u.mp4'
    '/dont-want-to-lose-u-audio.mp3' = 'dont-want-to-lose-u-audio.mp3'
    '/favorite-smile.mp4' = 'favorite-smile.mp4'
    '/favorite-smile-audio.mp3' = 'favorite-smile-audio.mp3'
    '/choosing-us.mp4' = 'choosing-us.mp4'
    '/choosing-us-audio.mp3' = 'choosing-us-audio.mp3'
    '/care-never-fades.mp4' = 'care-never-fades.mp4'
    '/care-never-fades-audio.mp3' = 'care-never-fades-audio.mp3'
    '/end-of-my-day.mp4' = 'end-of-my-day.mp4'
    '/end-of-my-day-audio.mp3' = 'end-of-my-day-audio.mp3'
    '/will-you-marry-me.mp4' = 'will-you-marry-me.mp4'
    '/will-you-marry-me-audio.mp3' = 'will-you-marry-me-audio.mp3'
    '/replacement-11.mp4' = 'replacement-11.mp4'
    '/replacement-11-audio.mp3' = 'replacement-11-audio.mp3'
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$port/")
$listener.Start()
Write-Output "Static server listening on http://localhost:$port/"

try {
    while ($listener.IsListening) {
        $context = $listener.GetContext()
        $path = [Uri]::UnescapeDataString($context.Request.Url.AbsolutePath)

        if (-not $files.ContainsKey($path)) {
            $context.Response.StatusCode = 404
            $context.Response.Close()
            continue
        }

        $filePath = Join-Path $root $files[$path]
        $bytes = [IO.File]::ReadAllBytes($filePath)
        $extension = [IO.Path]::GetExtension($filePath).ToLowerInvariant()
        switch ($extension) {
            '.html' { $context.Response.ContentType = 'text/html; charset=utf-8' }
            '.css' { $context.Response.ContentType = 'text/css; charset=utf-8' }
            '.js' { $context.Response.ContentType = 'application/javascript; charset=utf-8' }
            '.mp3' { $context.Response.ContentType = 'audio/mpeg' }
            '.mp4' { $context.Response.ContentType = 'video/mp4' }
            '.png' { $context.Response.ContentType = 'image/png' }
        }

        $start = 0
        $length = $bytes.Length
        $range = $context.Request.Headers['Range']
        if ($range -match '^bytes=(\d+)-(\d*)$') {
            $start = [int]$Matches[1]
            if ($start -ge $bytes.Length) {
                $context.Response.StatusCode = 416
                $context.Response.Close()
                continue
            }

            if ($Matches[2]) {
                $end = [Math]::Min([int]$Matches[2], $bytes.Length - 1)
                $length = $end - $start + 1
            }
            else {
                $length = $bytes.Length - $start
            }

            $context.Response.StatusCode = 206
            $context.Response.AddHeader('Content-Range', "bytes $start-$($start + $length - 1)/$($bytes.Length)")
        }

        $context.Response.AddHeader('Accept-Ranges', 'bytes')
        $context.Response.ContentLength64 = $length
        try {
            if ($context.Request.HttpMethod -ne 'HEAD') {
                $context.Response.OutputStream.Write($bytes, $start, $length)
            }
        }
        catch [System.Net.HttpListenerException] {
        }
        finally {
            $context.Response.Close()
        }
    }
}
finally {
    $listener.Stop()
    $listener.Close()
}
