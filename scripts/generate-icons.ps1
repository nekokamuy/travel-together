Add-Type -AssemblyName System.Drawing
function RoundPath($x,$y,$w,$h,$r){$p=New-Object System.Drawing.Drawing2D.GraphicsPath;$p.AddArc($x,$y,($r*2),($r*2),180,90);$p.AddArc(($x+$w-$r*2),$y,($r*2),($r*2),270,90);$p.AddArc(($x+$w-$r*2),($y+$h-$r*2),($r*2),($r*2),0,90);$p.AddArc($x,($y+$h-$r*2),($r*2),($r*2),90,90);$p.CloseFigure();return ,$p}
foreach($size in @(180,192,512)){
 $bitmap=New-Object System.Drawing.Bitmap($size,$size);$g=[System.Drawing.Graphics]::FromImage($bitmap);$g.SmoothingMode=[System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
 $light=[System.Drawing.ColorTranslator]::FromHtml('#ece9e1');$dark=[System.Drawing.ColorTranslator]::FromHtml('#68695e');$g.Clear($light);$g.ScaleTransform(($size/512),($size/512))
 $paper=New-Object System.Drawing.SolidBrush($light);$ink=New-Object System.Drawing.SolidBrush($dark);$outline=New-Object System.Drawing.Pen($dark,13);$outline.LineJoin=[System.Drawing.Drawing2D.LineJoin]::Round
 $map=New-Object System.Drawing.Drawing2D.GraphicsPath
 $map.AddBezier(126,174,212.667,155.333,299.333,155.333,386,174);$map.AddLine(386,174,386,352);$map.AddBezier(386,352,299.333,334.667,212.667,334.667,126,352);$map.CloseFigure()
 $g.FillPath($paper,$map);$g.DrawPath($outline,$map)
 foreach($x in @(96,384)){$roll=RoundPath $x 124 32 260 16;$g.FillPath($paper,$roll);$g.DrawPath($outline,$roll);$roll.Dispose()}
 $route=New-Object System.Drawing.Drawing2D.GraphicsPath;$route.AddBezier(167,294,139,241,166,203,201,224);$route.AddBezier(201,224,250,252,165,305,239,309);$route.AddBezier(239,309,313,313,321,309,333,240)
 $routePen=New-Object System.Drawing.Pen($dark,9);$routePen.DashPattern=@(.889,1.889);$routePen.DashCap=[System.Drawing.Drawing2D.DashCap]::Round;$g.DrawPath($routePen,$route);$g.FillEllipse($ink,160,287,14,14)
 $cross=New-Object System.Drawing.Pen($dark,16);$cross.StartCap=$cross.EndCap=[System.Drawing.Drawing2D.LineCap]::Round;$g.DrawLine($cross,318,211,348,241);$g.DrawLine($cross,348,211,318,241)
 $bitmap.Save((Join-Path $PSScriptRoot "../public/icon-$size.png"),[System.Drawing.Imaging.ImageFormat]::Png)
 foreach($resource in @($cross,$routePen,$route,$map,$outline,$paper,$ink,$g,$bitmap)){$resource.Dispose()}
}
