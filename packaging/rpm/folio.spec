%global _build_id_links none
%global debug_package %{nil}

Name:           folio
Version:        162.0.1
Release:        3%{?dist}
Summary:        Firefox-based browser with a sidebar and spaces
License:        MPL-2.0 AND GPL-3.0-or-later AND MIT
URL:            https://github.com/folio-browser/desktop
Source0:        %{name}-%{version}.linux-x86_64.tar.xz
Source1:        folio.desktop
Source2:        folio-mime.xml
Source3:        folio.appdata.xml
Source4:        LICENSE
Source5:        folio-wrapper.sh
Source6:        folio-icons.tar.gz

BuildArch:      x86_64
Requires:       gtk3
Requires:       hicolor-icon-theme
Requires(post):     desktop-file-utils
Requires(postun):   desktop-file-utils

%description
Folio Browser is a Firefox-based browser with a sidebar, spaces, a built-in
ad blocker, wallpaper-derived themes, split view, and WebGL/GPU acceleration.
This package is built from the Folio source tree on Firefox %{version}.

%prep
%setup -q -n firefox
tar -xzf %{SOURCE6} -C .

%install
install -d %{buildroot}%{_libdir}/%{name}
cp -a . %{buildroot}%{_libdir}/%{name}/
rm -f %{buildroot}%{_libdir}/%{name}/removed-files
ln -sf firefox %{buildroot}%{_libdir}/%{name}/folio

install -d %{buildroot}%{_bindir}
install -m 0755 %{SOURCE5} %{buildroot}%{_bindir}/%{name}

install -d %{buildroot}%{_datadir}/applications
install -m 0644 %{SOURCE1} %{buildroot}%{_datadir}/applications/io.github.folio_browser.Folio.desktop

install -d %{buildroot}%{_datadir}/mime/packages
install -m 0644 %{SOURCE2} %{buildroot}%{_datadir}/mime/packages/%{name}.xml

install -d %{buildroot}%{_datadir}/metainfo
install -m 0644 %{SOURCE3} %{buildroot}%{_datadir}/metainfo/io.github.folio_browser.Folio.metainfo.xml

for size in 16 22 24 32 48 64 128 256; do
  install -d %{buildroot}%{_datadir}/icons/hicolor/${size}x${size}/apps
  install -m 0644 icons/default${size}.png \
    %{buildroot}%{_datadir}/icons/hicolor/${size}x${size}/apps/%{name}.png
done
install -d %{buildroot}%{_datadir}/icons/hicolor/scalable/apps
install -m 0644 icons/folio-mark.svg \
  %{buildroot}%{_datadir}/icons/hicolor/scalable/apps/%{name}.svg

install -d %{buildroot}%{_datadir}/licenses/%{name}
install -m 0644 %{SOURCE4} %{buildroot}%{_datadir}/licenses/%{name}/LICENSE
install -m 0644 %{buildroot}%{_libdir}/%{name}/application.ini \
  %{buildroot}%{_datadir}/licenses/%{name}/application.ini

%post
/bin/touch --no-create %{_datadir}/icons/hicolor &>/dev/null || :
/usr/bin/update-desktop-database &>/dev/null || :
/usr/bin/update-mime-database %{_datadir}/mime &>/dev/null || :
if [ -x %{_bindir}/gtk-update-icon-cache ]; then
  %{_bindir}/gtk-update-icon-cache -q -t -f %{_datadir}/icons/hicolor &>/dev/null || :
fi

%postun
if [ "$1" -eq 0 ]; then
  /bin/touch --no-create %{_datadir}/icons/hicolor &>/dev/null || :
  /usr/bin/update-desktop-database &>/dev/null || :
  /usr/bin/update-mime-database %{_datadir}/mime &>/dev/null || :
  if [ -x %{_bindir}/gtk-update-icon-cache ]; then
    %{_bindir}/gtk-update-icon-cache -q -t -f %{_datadir}/icons/hicolor &>/dev/null || :
  fi
fi

%files
%license %{_datadir}/licenses/%{name}/LICENSE
%doc %{_datadir}/licenses/%{name}/application.ini
%{_bindir}/%{name}
%{_libdir}/%{name}/
%{_datadir}/applications/io.github.folio_browser.Folio.desktop
%{_datadir}/mime/packages/%{name}.xml
%{_datadir}/metainfo/io.github.folio_browser.Folio.metainfo.xml
%{_datadir}/icons/hicolor/*/apps/%{name}.*

%changelog
* Sat Dec 26 2026 Folio Fedora Packaging <folio@localhost> - 162.0.1-3
- Default see-through transparency off on Linux to avoid transparent windows on GNOME/Wayland; keep blur opt-in for KDE/Hyprland.

* Sat Dec 26 2026 Folio Fedora Packaging <folio@localhost> - 162.0.1-2
- Fix missing Folio browser-shared.css in packaged omni.ja; restore full stylesheet and add CSS integrity checks.

* Sat Dec 26 2026 Folio Fedora Packaging <folio@localhost> - 162.0.1-1
- Native Fedora 45 x86_64 package built from Folio on Firefox 162.0.1.
