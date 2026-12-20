require 'xcodeproj'

project = Xcodeproj::Project.open('Nitka.xcodeproj')
app = project.targets.find { |t| t.name == 'Nitka' }
name = 'NitkaLive'
existing = project.targets.find { |t| t.name == name }

widget = existing || project.new_target(:app_extension, name, :ios, '18.0')
widget.build_configurations.each do |config|
  host = app.build_configurations.find { |c| c.name == config.name }
  config.build_settings.merge!(host.build_settings.slice('DEVELOPMENT_TEAM', 'CODE_SIGN_STYLE'))
  config.build_settings.merge!(
    'PRODUCT_NAME' => name,
    'PRODUCT_BUNDLE_IDENTIFIER' => 'fit.nitka.tracker.live',
    'SWIFT_VERSION' => '5.0',
    'SWIFT_ACTIVE_COMPILATION_CONDITIONS' => '$(inherited) WIDGET',
    'TARGETED_DEVICE_FAMILY' => '1',
    'APPLICATION_EXTENSION_API_ONLY' => 'YES',
    'SKIP_INSTALL' => 'YES',
    'INFOPLIST_FILE' => '../live-activity/Info.plist',
    'MARKETING_VERSION' => ARGV[0],
    'CURRENT_PROJECT_VERSION' => ARGV[1]
  )
end

bundle = app.shell_script_build_phases.find { |phase| phase.name == 'Bundle workout actions' } ||
  app.new_shell_script_build_phase('Bundle workout actions')
bundle.shell_script = <<~SH
  set -e
  cd "$PROJECT_DIR/.."
  export PATH="$HOME/.bun/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
  bun build live-activity/actions.ts --format=iife --minify --outfile="$TARGET_BUILD_DIR/$UNLOCALIZED_RESOURCES_FOLDER_PATH/workout.js"
  bun live-activity/sounds.ts "$TARGET_BUILD_DIR/$UNLOCALIZED_RESOURCES_FOLDER_PATH"
SH
bundle.always_out_of_date = '1'

if existing
  project.save
  exit
end

group = project.main_group.new_group(name, '../live-activity')
shared = group.new_file('Workout.swift')
app.add_file_references([shared])
widget.add_file_references([shared, group.new_file('Widget.swift')])
app.add_dependency(widget)
embed = app.new_copy_files_build_phase('Embed workout extension')
embed.symbol_dst_subfolder_spec = :plug_ins
embed.add_file_reference(widget.product_reference).settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
app.build_phases.move(embed, 0)
project.save
